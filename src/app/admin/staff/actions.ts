"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sendRiderWhatsApp } from "@/lib/rider-whatsapp";
import {
  PAY_BASES,
  STAFF_DOCUMENT_TYPES,
  STAFF_MANAGEMENT_ROLES,
  STAFF_SALARY_ROLES,
  buildStaffLinkMessage,
  normalizeIban,
  parseDateKey,
  parseStaffMoney,
  validateStaffProfile,
  type PayBasis,
  type StaffDocumentType
} from "@/lib/staff";
import { clearStaffPagePin, newPinError, setStaffPagePin } from "@/lib/staff-page-pin";
import { newStaffPortalToken } from "@/lib/staff-portal-data";
import { isTeamLogin } from "@/lib/staff-team-alerts-data";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { buildWhatsAppUrl, normalizeCustomerPhone } from "@/lib/whatsapp";

// Staff management writes. Every action re-checks the role and scopes each
// query by the session's restaurant_id. Salary actions are owner-only.

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type StaffFormState = { error?: string; success?: string };

export type StaffLinkState = {
  error?: string;
  success?: string;
  /** Shown once when WhatsApp could not deliver, so it can be shared by hand. */
  manualUrl?: string;
  /** Opens WhatsApp on this device with the message ready to send. */
  manualWhatsAppUrl?: string;
};

function field(formData: FormData, key: string, maxLength: number) {
  return String(formData.get(key) ?? "").trim().slice(0, maxLength);
}

function managers() {
  return requireRestaurantRole([...STAFF_MANAGEMENT_ROLES], { area: "staff" });
}

function revalidateStaff(staffId?: string) {
  revalidatePath("/admin/staff");
  if (staffId) revalidatePath(`/admin/staff/${staffId}`);
}

function profileFields(formData: FormData, phoneCountryCode: string | undefined) {
  return {
    full_name: field(formData, "full_name", 200),
    phone: normalizeCustomerPhone(field(formData, "phone", 30), phoneCountryCode),
    job_title: field(formData, "job_title", 120),
    employment_type: field(formData, "employment_type", 20),
    joining_date: field(formData, "joining_date", 20),
    probation_end_date: field(formData, "probation_end_date", 20),
    status: field(formData, "status", 20),
    leaving_date: field(formData, "leaving_date", 20),
    notes: field(formData, "notes", 1200),
    weekly_day_off: field(formData, "weekly_day_off", 2),
    document_profile: field(formData, "document_profile", 20)
  };
}

export async function createStaffMemberAction(
  _previous: StaffFormState,
  formData: FormData
): Promise<StaffFormState> {
  const session = await managers();
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Staff records are unavailable." };

  const parsed = validateStaffProfile({
    ...profileFields(formData, session.restaurant.phone_country_code),
    status: "active",
    leaving_date: ""
  });
  if (!parsed.ok) return { error: parsed.error };

  const { data, error } = await admin
    .from("staff_members")
    .insert({
      ...parsed.value,
      restaurant_id: session.restaurantId,
      created_by_user_id: session.userId
    })
    .select("id")
    .single();
  if (error?.code === "P0025") return { error: "25 active employees allowed. Mark a departed employee as left first." };
  if (error || !data) {
    return {
      error:
        error?.code === "23505"
          ? "A staff member with that WhatsApp number already exists."
          : "The staff member could not be added. Please try again."
    };
  }

  revalidateStaff();
  redirect(`/admin/staff/${data.id}?added=1`);
}

export async function updateStaffMemberAction(
  _previous: StaffFormState,
  formData: FormData
): Promise<StaffFormState> {
  const session = await managers();
  const admin = getSupabaseAdmin();
  const staffId = field(formData, "staff_id", 80);
  if (!admin) return { error: "Staff records are unavailable." };
  if (!UUID_PATTERN.test(staffId)) return { error: "Staff member not found." };

  const parsed = validateStaffProfile(profileFields(formData, session.restaurant.phone_country_code));
  if (!parsed.ok) return { error: parsed.error };

  const { data, error } = await admin
    .from("staff_members")
    .update(parsed.value)
    .eq("id", staffId)
    .eq("restaurant_id", session.restaurantId)
    .select("id");
  if (error?.code === "P0025") return { error: "25 active employees allowed. Mark a departed employee as left first." };
  if (error) {
    return {
      error:
        error.code === "23505"
          ? "Another staff member already has that WhatsApp number."
          : "The changes could not be saved. Please try again."
    };
  }
  if (!data || data.length === 0) return { error: "Staff member not found." };

  // Someone who has left loses their private link straight away.
  if (parsed.value.status === "left") {
    await admin
      .from("staff_portal_links")
      .delete()
      .eq("staff_id", staffId)
      .eq("restaurant_id", session.restaurantId);
  }

  revalidateStaff(staffId);
  return { success: "Saved." };
}

export async function addStaffDocumentAction(
  _previous: StaffFormState,
  formData: FormData
): Promise<StaffFormState> {
  const session = await managers();
  const admin = getSupabaseAdmin();
  const staffId = field(formData, "staff_id", 80);
  const documentType = field(formData, "document_type", 30);
  const label = field(formData, "document_label", 80);
  const number = field(formData, "document_number", 60);
  const issuedRaw = field(formData, "issued_on", 20);
  const expiresRaw = field(formData, "expires_on", 20);
  const note = field(formData, "note", 300);

  if (!admin) return { error: "Staff records are unavailable." };
  if (!UUID_PATTERN.test(staffId)) return { error: "Staff member not found." };
  if (!(STAFF_DOCUMENT_TYPES as ReadonlyArray<string>).includes(documentType)) {
    return { error: "Choose the document type." };
  }
  if (documentType === "other" && !label) return { error: "Name the document." };

  const issued = issuedRaw ? parseDateKey(issuedRaw) : null;
  const expires = expiresRaw ? parseDateKey(expiresRaw) : null;
  if (issuedRaw && !issued) return { error: "Enter a valid issue date." };
  if (expiresRaw && !expires) return { error: "Enter a valid expiry date." };
  if (issued && expires && expires < issued) {
    return { error: "The expiry date cannot be before the issue date." };
  }

  const member = await admin
    .from("staff_members")
    .select("id")
    .eq("id", staffId)
    .eq("restaurant_id", session.restaurantId)
    .maybeSingle();
  if (member.error || !member.data) return { error: "Staff member not found." };

  const { error } = await admin.from("staff_documents").insert({
    restaurant_id: session.restaurantId,
    staff_id: staffId,
    document_type: documentType as StaffDocumentType,
    document_label: documentType === "other" ? label : null,
    document_number: number || null,
    issued_on: issued,
    expires_on: expires,
    note: note || null,
    created_by_user_id: session.userId
  });
  if (error) return { error: "The document could not be saved. Please try again." };

  revalidateStaff(staffId);
  return { success: "Document added." };
}

export async function deleteStaffDocumentAction(formData: FormData) {
  const session = await managers();
  const admin = getSupabaseAdmin();
  const staffId = field(formData, "staff_id", 80);
  const documentId = field(formData, "document_id", 80);
  if (!admin || !UUID_PATTERN.test(staffId) || !UUID_PATTERN.test(documentId)) return;

  const { error } = await admin
    .from("staff_documents")
    .delete()
    .eq("id", documentId)
    .eq("staff_id", staffId)
    .eq("restaurant_id", session.restaurantId);
  if (error) throw new Error("The document could not be removed.");
  revalidateStaff(staffId);
}

export async function setStaffOnPayrollAction(
  _previous: StaffFormState,
  formData: FormData
): Promise<StaffFormState> {
  // Owners only, like salaries.
  const session = await requireRestaurantRole([...STAFF_SALARY_ROLES], { area: "staff" });
  const admin = getSupabaseAdmin();
  const staffId = field(formData, "staff_id", 80);
  if (!admin) return { error: "Staff records are unavailable." };
  if (!UUID_PATTERN.test(staffId)) return { error: "Staff member not found." };
  const value = formData.get("on_payroll");
  if (value !== "on" && value !== "off") return { error: "Choose a payroll setting." };
  const onPayroll = value === "on";

  const { data, error } = await admin
    .from("staff_members")
    .update({ on_payroll: onPayroll })
    .eq("id", staffId)
    .eq("restaurant_id", session.restaurantId)
    .select("id");
  if (error) return { error: "The change could not be saved. Please try again." };
  if (!data || data.length === 0) return { error: "Staff member not found." };

  revalidateStaff(staffId);
  revalidatePath("/admin/staff/payroll");
  return { success: onPayroll ? "Included in payroll." : "Not on payroll. Payroll will skip them." };
}

export async function saveStaffCompensationAction(
  _previous: StaffFormState,
  formData: FormData
): Promise<StaffFormState> {
  // Owners only: managers never see or change salaries.
  const session = await requireRestaurantRole([...STAFF_SALARY_ROLES], { area: "staff" });
  const admin = getSupabaseAdmin();
  const staffId = field(formData, "staff_id", 80);
  if (!admin) return { error: "Staff records are unavailable." };
  if (!UUID_PATTERN.test(staffId)) return { error: "Staff member not found." };

  const payBasis = field(formData, "pay_basis", 20);
  if (!(PAY_BASES as ReadonlyArray<string>).includes(payBasis)) return { error: "Choose how they are paid." };

  const amounts = {
    basic_amount: parseStaffMoney(field(formData, "basic_amount", 20)),
    housing_allowance: parseStaffMoney(field(formData, "housing_allowance", 20)),
    transport_allowance: parseStaffMoney(field(formData, "transport_allowance", 20)),
    other_allowance: parseStaffMoney(field(formData, "other_allowance", 20))
  };
  if (Object.values(amounts).some((value) => value === null)) {
    return { error: "Enter amounts as numbers, like 2500 or 2500.50." };
  }

  const iban = normalizeIban(field(formData, "iban", 60));
  if (iban === "invalid") return { error: "Enter a valid IBAN, like AE07 0331 2345 6789 0123 456." };

  const effectiveRaw = field(formData, "effective_from", 20);
  const effective = effectiveRaw ? parseDateKey(effectiveRaw) : null;
  if (effectiveRaw && !effective) return { error: "Enter a valid date." };

  const member = await admin
    .from("staff_members")
    .select("id")
    .eq("id", staffId)
    .eq("restaurant_id", session.restaurantId)
    .maybeSingle();
  if (member.error || !member.data) return { error: "Staff member not found." };

  const bankName = field(formData, "bank_name", 80);
  const { error } = await admin.from("staff_compensation").upsert(
    {
      staff_id: staffId,
      restaurant_id: session.restaurantId,
      pay_basis: payBasis as PayBasis,
      ...(amounts as Record<keyof typeof amounts, number>),
      bank_name: bankName || null,
      iban,
      effective_from: effective,
      updated_by_user_id: session.userId
    },
    { onConflict: "staff_id" }
  );
  if (error) return { error: "The salary could not be saved. Please try again." };

  revalidateStaff(staffId);
  return { success: "Salary saved." };
}

async function loadMemberForLink(staffId: string, restaurantId: string) {
  const admin = getSupabaseAdmin();
  if (!admin) return null;
  const { data, error } = await admin
    .from("staff_members")
    .select("id,full_name,phone,status")
    .eq("id", staffId)
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (error || !data) return null;
  return data as { id: string; full_name: string; phone: string; status: string };
}

/**
 * Create (or replace) the staff member's private link and send it on
 * WhatsApp. Replacing invalidates the old link and the phone it was locked to.
 */
export async function sendStaffLinkAction(
  _previous: StaffLinkState,
  formData: FormData
): Promise<StaffLinkState> {
  const session = await managers();
  const admin = getSupabaseAdmin();
  const staffId = field(formData, "staff_id", 80);
  if (!admin) return { error: "Staff links are unavailable." };
  if (!UUID_PATTERN.test(staffId)) return { error: "Staff member not found." };

  const member = await loadMemberForLink(staffId, session.restaurantId);
  if (!member) return { error: "Staff member not found." };
  if (member.status === "left") return { error: "Staff who have left cannot get a link." };

  const link = newStaffPortalToken();
  const { error } = await admin.from("staff_portal_links").upsert(
    {
      staff_id: staffId,
      restaurant_id: session.restaurantId,
      token_hash: link.hash,
      device_hash: null,
      device_bound_at: null,
      last_seen_at: null,
      created_by_user_id: session.userId,
      created_at: new Date().toISOString()
    },
    { onConflict: "staff_id" }
  );
  if (error) return { error: "The link could not be created. Please try again." };
  revalidateStaff(staffId);

  const message = buildStaffLinkMessage({
    staffName: member.full_name,
    restaurantName: session.restaurant.name,
    url: link.url
  });
  const manual = {
    manualUrl: link.url,
    manualWhatsAppUrl: buildWhatsAppUrl(member.phone, message, session.restaurant.phone_country_code)
  };
  try {
    const result = await sendRiderWhatsApp({
      restaurantId: session.restaurantId,
      phone: member.phone,
      phoneCountryCode: session.restaurant.phone_country_code,
      message
    });
    if (result.delivered) return { success: `Link sent to ${member.full_name} on WhatsApp.` };
    return {
      error:
        result.reason === "no_open_service_window"
          ? "WhatsApp could not send because this number hasn't messaged the restaurant in the last 24 hours. Share the link below yourself, or ask them to message the restaurant and send again."
          : "WhatsApp did not accept the message. Share the link below yourself.",
      ...manual
    };
  } catch {
    return { error: "WhatsApp is not connected. Share the link below yourself.", ...manual };
  }
}

/** Let the link be activated on a new phone (e.g. the staff member changed phones). */
export async function resetStaffLinkDeviceAction(formData: FormData) {
  const session = await managers();
  const admin = getSupabaseAdmin();
  const staffId = field(formData, "staff_id", 80);
  if (!admin || !UUID_PATTERN.test(staffId)) return;
  const { error } = await admin
    .from("staff_portal_links")
    .update({ device_hash: null, device_bound_at: null })
    .eq("staff_id", staffId)
    .eq("restaurant_id", session.restaurantId);
  if (error) throw new Error("The link could not be reset.");
  revalidateStaff(staffId);
}

export async function revokeStaffLinkAction(formData: FormData) {
  const session = await managers();
  const admin = getSupabaseAdmin();
  const staffId = field(formData, "staff_id", 80);
  if (!admin || !UUID_PATTERN.test(staffId)) return;
  const { error } = await admin
    .from("staff_portal_links")
    .delete()
    .eq("staff_id", staffId)
    .eq("restaurant_id", session.restaurantId);
  if (error) throw new Error("The link could not be turned off.");
  revalidateStaff(staffId);
}

/**
 * Owners only: link a staff profile to its dashboard login (or unlink with an
 * empty user_id). A linked owner or manager gets team alerts on their staff
 * page; what they see follows the login's live dashboard role.
 */
export async function linkStaffDashboardLoginAction(
  _previous: StaffFormState,
  formData: FormData
): Promise<StaffFormState> {
  const session = await requireRestaurantRole([...STAFF_SALARY_ROLES], { area: "staff" });
  const admin = getSupabaseAdmin();
  const staffId = field(formData, "staff_id", 80);
  const userId = field(formData, "user_id", 80);
  if (!admin) return { error: "Staff records are unavailable." };
  if (!UUID_PATTERN.test(staffId)) return { error: "Staff member not found." };
  if (userId && !UUID_PATTERN.test(userId)) return { error: "Choose a dashboard login." };

  if (userId) {
    let allowed = false;
    try {
      allowed = await isTeamLogin(session.restaurantId, userId);
    } catch {
      return { error: "Dashboard logins could not be checked. Please try again." };
    }
    if (!allowed) return { error: "Choose an owner or manager login of this restaurant." };
  }

  const { data, error } = await admin
    .from("staff_members")
    .update({ user_id: userId || null })
    .eq("id", staffId)
    .eq("restaurant_id", session.restaurantId)
    .neq("status", "left")
    .select("id");
  if (error) {
    return {
      error:
        error.code === "23505"
          ? "That login is already linked to another staff member."
          : "The change could not be saved. Please try again."
    };
  }
  if (!data || data.length === 0) return { error: "Staff member not found." };

  revalidateStaff(staffId);
  return {
    success: userId
      ? "Linked. They'll see team alerts on their staff page."
      : "Unlinked. They no longer get team alerts on their staff page."
  };
}

/**
 * Set, change or remove the signed-in owner's own staff-page PIN, which they
 * enter to decide salary advances from their staff page. Only their own
 * staff profile (the one linked to this login) is ever touched.
 */
export async function saveStaffPagePinAction(_previous: StaffFormState, formData: FormData): Promise<StaffFormState> {
  const session = await requireRestaurantRole([...STAFF_SALARY_ROLES], { area: "staff" });
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Staff records are unavailable." };
  const remove = formData.get("remove") === "1";
  const pin = field(formData, "pin", 12);
  const confirm = field(formData, "pin_confirm", 12);
  if (!remove) {
    const pinError = newPinError(pin);
    if (pinError) return { error: pinError };
    if (pin !== confirm) return { error: "The two PINs don't match." };
  }

  const { data: self, error: selfError } = await admin
    .from("staff_members")
    .select("id")
    .eq("restaurant_id", session.restaurantId)
    .eq("user_id", session.userId)
    .neq("status", "left")
    .maybeSingle();
  if (selfError) return { error: "The PIN could not be saved. Please try again." };
  if (!self) return { error: "Link your own dashboard login to your staff profile first." };

  try {
    if (remove) await clearStaffPagePin(session.restaurantId, self.id);
    else await setStaffPagePin(session.restaurantId, self.id, pin);
  } catch {
    return { error: "The PIN could not be saved. Please try again." };
  }
  revalidateStaff(self.id);
  return { success: remove ? "PIN removed. Advances can only be decided in the dashboard now." : "PIN saved." };
}

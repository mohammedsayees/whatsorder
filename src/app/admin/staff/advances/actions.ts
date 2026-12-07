"use server";

import { revalidatePath } from "next/cache";
import { formatCurrency } from "@/lib/currency";
import { sendRiderWhatsApp } from "@/lib/rider-whatsapp";
import { STAFF_SALARY_ROLES, parseDateKey } from "@/lib/staff";
import {
  ADVANCE_PAYMENT_METHODS,
  advanceBalances,
  advanceDecisionMessage,
  parseAdvanceAmount,
  parseAdvanceLimit,
  type AdvancePaymentMethod
} from "@/lib/staff-advances";
import { getAdvance, getAdvanceRoom, getAdvances, getRepayments } from "@/lib/staff-advances-data";
import { staffToday } from "@/lib/staff-data";
import { fromFils } from "@/lib/staff-payroll";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { buildWhatsAppUrl } from "@/lib/whatsapp";

// Salary advance writes. Owner roles only (restaurant_admin, owner): salary
// data. Every query is scoped by the session's restaurant_id.

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AdvanceFormState = { error?: string; success?: string; warning?: string; manualWhatsAppUrl?: string };

type Session = Awaited<ReturnType<typeof owners>>;
type Member = { id: string; full_name: string; phone: string; status: string };

function field(formData: FormData, key: string, maxLength: number) {
  return String(formData.get(key) ?? "").trim().slice(0, maxLength);
}

function owners() {
  return requireRestaurantRole([...STAFF_SALARY_ROLES]);
}

function requireAdmin() {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("Advances are unavailable.");
  return admin;
}

function revalidateAdvances() {
  revalidatePath("/admin/staff/advances");
  revalidatePath("/admin/staff/payroll", "layout");
  revalidatePath("/admin/shifts");
}

function money(session: Session, fils: number) {
  return formatCurrency(fromFils(fils), session.restaurant);
}

async function loadMember(restaurantId: string, staffId: string): Promise<Member | null> {
  const { data, error } = await requireAdmin()
    .from("staff_members")
    .select("id,full_name,phone,status")
    .eq("id", staffId)
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (error) throw new Error("Staff member could not be loaded.");
  return (data as Member | null) ?? null;
}

/** Send the decision; when WhatsApp can't deliver, hand the owner a link to send it themselves. */
async function notify(session: Session, phone: string, message: string): Promise<Pick<AdvanceFormState, "warning" | "manualWhatsAppUrl">> {
  const manual = { manualWhatsAppUrl: buildWhatsAppUrl(phone, message, session.restaurant.phone_country_code) };
  try {
    const result = await sendRiderWhatsApp({
      restaurantId: session.restaurantId,
      phone,
      phoneCountryCode: session.restaurant.phone_country_code,
      message
    });
    if (result.delivered) return {};
    return {
      warning:
        result.reason === "no_open_service_window"
          ? "WhatsApp couldn't send because this number hasn't messaged the restaurant in the last 24 hours. Send it yourself:"
          : "WhatsApp didn't accept the message. Send it yourself:",
      ...manual
    };
  } catch {
    return { warning: "WhatsApp is not connected. Send it yourself:", ...manual };
  }
}

function paymentFields(session: Session, formData: FormData): { method: AdvancePaymentMethod; paidOn: string } | string {
  const method = field(formData, "payment_method", 20);
  if (!(ADVANCE_PAYMENT_METHODS as ReadonlyArray<string>).includes(method)) return "Choose how the advance was paid.";
  const paidOn = parseDateKey(field(formData, "paid_on", 10));
  if (!paidOn) return "Choose the date it was paid.";
  if (paidOn > staffToday(session.restaurant)) return "The paid date can't be in the future.";
  if (method === "cash_till" && paidOn !== staffToday(session.restaurant)) {
    return "Cash from the till is recorded on today's open shift. Use today's date, or choose another payment method.";
  }
  return { method: method as AdvancePaymentMethod, paidOn };
}

/** Error when the amount is over the owner's limit and the owner didn't tick "above the limit". */
async function limitError(session: Session, staffId: string, amountFils: number, formData: FormData): Promise<string | null> {
  if (formData.get("over_limit") === "on") return null;
  const room = await getAdvanceRoom(session.restaurantId, staffId);
  if (!room || amountFils <= room.availableFils) return null;
  const why = room.salaryKnown
    ? `The limit allows ${money(session, room.availableFils)} more (${room.limitPercent}% of monthly salary, less what's owed).`
    : "No salary is set for this person, so the limit can't be worked out.";
  return `${why} Tick “Above the limit” to go ahead anyway.`;
}

async function openShiftId(restaurantId: string): Promise<string | null> {
  const { data } = await requireAdmin()
    .from("restaurant_shifts")
    .select("id")
    .eq("restaurant_id", restaurantId)
    .eq("status", "open")
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

/** Mark an approved advance as given (cash from the till adds a paid-out to the open shift). */
async function payAdvance(session: Session, advanceId: string, method: AdvancePaymentMethod, paidOn: string): Promise<string | null> {
  let shiftId: string | null = null;
  if (method === "cash_till") {
    shiftId = await openShiftId(session.restaurantId);
    if (!shiftId) return "No shift is open. Open a shift to pay from the till, or choose another payment method.";
  }
  const { error } = await requireAdmin().rpc("pay_staff_salary_advance", {
    target_restaurant_id: session.restaurantId,
    target_advance_id: advanceId,
    requested_method: method,
    requested_paid_on: paidOn,
    target_shift_id: shiftId,
    event_actor_user_id: session.userId
  });
  if (!error) return null;
  if (/Open shift not found/i.test(error.message)) return "The shift was closed. Open a shift, or choose another payment method.";
  if (/not waiting to be paid/i.test(error.message)) return "This advance is not waiting to be paid.";
  return "The advance could not be marked as given. Please try again.";
}

/** Approve (optionally a different amount) or reject a request, then tell the person on WhatsApp. */
export async function decideAdvanceAction(_previous: AdvanceFormState, formData: FormData): Promise<AdvanceFormState> {
  const session = await owners();
  const advanceId = field(formData, "advance_id", 80);
  const decision = field(formData, "decision", 10);
  const note = field(formData, "note", 300) || null;
  if (!UUID_PATTERN.test(advanceId) || (decision !== "approve" && decision !== "reject")) {
    return { error: "Refresh the page and try again." };
  }
  const advance = await getAdvance(session.restaurantId, advanceId);
  if (!advance) return { error: "Advance request not found." };
  if (advance.status !== "requested") return { error: "This request has already been decided." };
  const member = await loadMember(session.restaurantId, advance.staff_id);
  if (!member) return { error: "Staff member not found." };

  const approved = decision === "approve";
  let amountFils: number | null = null;
  if (approved) {
    const raw = field(formData, "amount", 14);
    amountFils = raw ? parseAdvanceAmount(raw) : advance.requested_fils;
    if (!amountFils) return { error: "Enter the amount to approve." };
    const overLimit = await limitError(session, advance.staff_id, amountFils, formData);
    if (overLimit) return { error: overLimit };
  }

  const { data, error } = await requireAdmin()
    .from("staff_salary_advances")
    .update({
      status: approved ? "approved" : "rejected",
      amount_fils: amountFils,
      decided_by_user_id: session.userId,
      decided_at: new Date().toISOString(),
      decision_note: note
    })
    .eq("id", advanceId)
    .eq("restaurant_id", session.restaurantId)
    .eq("status", "requested")
    .select("id");
  if (error) return { error: "The decision could not be saved. Please try again." };
  if (!data || data.length === 0) return { error: "This request has already been decided." };
  revalidateAdvances();

  const amount = amountFils ? money(session, amountFils) : "";
  const message = advanceDecisionMessage({
    staffName: member.full_name,
    restaurantName: session.restaurant.name,
    approved,
    amount,
    note
  });
  return {
    success: approved
      ? `Approved ${amount} for ${member.full_name}. Mark it as given when you hand it over.`
      : `Request from ${member.full_name} not approved.`,
    ...(await notify(session, member.phone, message))
  };
}

/** The approved advance was handed over. */
export async function markAdvanceGivenAction(_previous: AdvanceFormState, formData: FormData): Promise<AdvanceFormState> {
  const session = await owners();
  const advanceId = field(formData, "advance_id", 80);
  if (!UUID_PATTERN.test(advanceId)) return { error: "Refresh the page and try again." };
  const payment = paymentFields(session, formData);
  if (typeof payment === "string") return { error: payment };
  const error = await payAdvance(session, advanceId, payment.method, payment.paidOn);
  if (error) return { error };
  revalidateAdvances();
  return {
    success:
      payment.method === "cash_till"
        ? "Marked as given and recorded as a paid-out on the open shift."
        : "Marked as given. It will be deducted from the next payroll."
  };
}

/** Record an advance that was already given (e.g. cash handed over before it was entered). */
export async function recordAdvanceAction(_previous: AdvanceFormState, formData: FormData): Promise<AdvanceFormState> {
  const session = await owners();
  const staffId = field(formData, "staff_id", 80);
  if (!UUID_PATTERN.test(staffId)) return { error: "Choose a staff member." };
  const amountFils = parseAdvanceAmount(field(formData, "amount", 14));
  if (!amountFils) return { error: "Enter an amount above zero." };
  const payment = paymentFields(session, formData);
  if (typeof payment === "string") return { error: payment };
  const member = await loadMember(session.restaurantId, staffId);
  if (!member) return { error: "Staff member not found." };
  if (member.status === "left") return { error: `${member.full_name} has left.` };
  const overLimit = await limitError(session, staffId, amountFils, formData);
  if (overLimit) return { error: overLimit };

  const admin = requireAdmin();
  const now = new Date().toISOString();
  const { data: row, error } = await admin
    .from("staff_salary_advances")
    .insert({
      restaurant_id: session.restaurantId,
      staff_id: staffId,
      requested_fils: amountFils,
      amount_fils: amountFils,
      reason: field(formData, "reason", 300) || null,
      status: "approved",
      requested_via: "owner",
      requested_by_user_id: session.userId,
      decided_by_user_id: session.userId,
      decided_at: now
    })
    .select("id")
    .single();
  if (error || !row) return { error: "The advance could not be saved. Please try again." };

  const payError = await payAdvance(session, row.id as string, payment.method, payment.paidOn);
  if (payError) {
    await admin.from("staff_salary_advances").delete().eq("id", row.id).eq("restaurant_id", session.restaurantId).eq("status", "approved");
    return { error: payError };
  }
  revalidateAdvances();
  return { success: `Recorded ${money(session, amountFils)} given to ${member.full_name}. It will be deducted from the next payroll.` };
}

/** Cancel an approved advance that was never handed over. */
export async function cancelAdvanceAction(formData: FormData) {
  const session = await owners();
  const advanceId = field(formData, "advance_id", 80);
  if (!UUID_PATTERN.test(advanceId)) return;
  await requireAdmin()
    .from("staff_salary_advances")
    .update({ status: "cancelled" })
    .eq("id", advanceId)
    .eq("restaurant_id", session.restaurantId)
    .eq("status", "approved");
  revalidateAdvances();
}

/** Record money paid back outside payroll (cash) or forgiven (write-off). */
export async function recordRepaymentAction(_previous: AdvanceFormState, formData: FormData): Promise<AdvanceFormState> {
  const session = await owners();
  const staffId = field(formData, "staff_id", 80);
  if (!UUID_PATTERN.test(staffId)) return { error: "Choose a staff member." };
  const source = field(formData, "source", 12);
  if (source !== "cash" && source !== "write_off") return { error: "Choose paid back in cash or write off." };
  const amountFils = parseAdvanceAmount(field(formData, "amount", 14));
  if (!amountFils) return { error: "Enter an amount above zero." };
  const note = field(formData, "note", 300);
  if (!note) return { error: source === "cash" ? "Add a note, e.g. “Paid back at the counter”." : "Add a reason for writing it off." };
  const member = await loadMember(session.restaurantId, staffId);
  if (!member) return { error: "Staff member not found." };

  const [advances, repayments] = await Promise.all([
    getAdvances(session.restaurantId, staffId),
    getRepayments(session.restaurantId, staffId)
  ]);
  const owed = advanceBalances(advances, repayments).get(staffId)?.outstandingFils ?? 0;
  if (owed === 0) return { error: `${member.full_name} doesn't owe any advance.` };
  if (amountFils > owed) return { error: `${member.full_name} owes ${money(session, owed)}. Enter that or less.` };

  const { error } = await requireAdmin().from("staff_advance_repayments").insert({
    restaurant_id: session.restaurantId,
    staff_id: staffId,
    amount_fils: amountFils,
    source,
    note,
    recorded_by_user_id: session.userId
  });
  if (error) return { error: "The repayment could not be saved. Please try again." };
  revalidateAdvances();
  return {
    success:
      source === "cash"
        ? `Recorded ${money(session, amountFils)} paid back by ${member.full_name}.`
        : `Wrote off ${money(session, amountFils)} for ${member.full_name}.`
  };
}

/** Owner: the advance limit as a percent of monthly salary (empty = no limit). */
export async function saveAdvanceLimitAction(_previous: AdvanceFormState, formData: FormData): Promise<AdvanceFormState> {
  const session = await owners();
  const parsed = parseAdvanceLimit(field(formData, "limit_percent", 4));
  if (!parsed.ok) return { error: parsed.error };
  const { error } = await requireAdmin().from("staff_attendance_settings").upsert(
    {
      restaurant_id: session.restaurantId,
      advance_limit_percent: parsed.value,
      updated_by_user_id: session.userId,
      updated_at: new Date().toISOString()
    },
    { onConflict: "restaurant_id" }
  );
  if (error) return { error: "The limit could not be saved. Please try again." };
  revalidateAdvances();
  return { success: parsed.value === null ? "No advance limit." : `Limit saved: ${parsed.value}% of monthly salary.` };
}

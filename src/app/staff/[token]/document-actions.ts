"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { publicAppUrl } from "@/lib/public-app-url";
import { sendStaffAlert, staffAlertHasTargets } from "@/lib/staff-alerts";
import { getLateRules } from "@/lib/staff-attendance-data";
import { STAFF_DOCUMENT_BUCKET, inspectStaffDocumentUpload } from "@/lib/staff-document-upload";
import {
  MAX_PENDING_SUBMISSIONS,
  SUBMISSIONS_DAILY_LIMIT,
  documentSubmittedAlert,
  submissionDisplayName,
  validateSubmissionInput
} from "@/lib/staff-document-submissions";
import { utcDayStartIso } from "@/lib/staff-feedback";
import { STAFF_DEVICE_COOKIE, STAFF_TOKEN_PATTERN, resolveStaffForDevice } from "@/lib/staff-portal-data";
import { getSupabaseAdmin } from "@/lib/supabase";

// Staff send a photo or PDF of their own document from the private staff
// link. Only the phone the link is locked to can send or cancel. Uploads wait
// for an owner, who approves or rejects them on the dashboard. Alerts carry
// the staff name and document kind only, never numbers.

export type StaffDocumentUploadState = { error?: string; success?: string };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_ACTIVE = "This link isn't active on this phone. Ask your manager.";

function field(formData: FormData, key: string, maxLength: number) {
  return String(formData.get(key) ?? "").slice(0, maxLength);
}

async function staffForToken(token: string) {
  if (!STAFF_TOKEN_PATTERN.test(token)) return null;
  const jar = await cookies();
  return resolveStaffForDevice(token, jar.get(STAFF_DEVICE_COOKIE)?.value);
}

export async function submitStaffDocumentAction(
  _previous: StaffDocumentUploadState,
  formData: FormData
): Promise<StaffDocumentUploadState> {
  const token = field(formData, "token", 80).trim();
  let staff: Awaited<ReturnType<typeof resolveStaffForDevice>>;
  try {
    staff = await staffForToken(token);
  } catch {
    return { error: "Something went wrong. Please try again." };
  }
  if (!staff) return { error: NOT_ACTIVE };

  const parsed = validateSubmissionInput({
    documentType: field(formData, "document_type", 30),
    documentLabel: field(formData, "document_label", 120),
    staffNote: field(formData, "staff_note", 300)
  });
  if (!parsed.ok) return { error: parsed.error };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Take a photo or choose a PDF of the document." };

  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Something went wrong. Please try again." };

  const [pending, today] = await Promise.all([
    admin
      .from("staff_document_submissions")
      .select("id", { count: "exact", head: true })
      .eq("restaurant_id", staff.restaurantId)
      .eq("staff_id", staff.staffId)
      .eq("status", "pending"),
    admin
      .from("staff_document_submissions")
      .select("id", { count: "exact", head: true })
      .eq("restaurant_id", staff.restaurantId)
      .eq("staff_id", staff.staffId)
      .gte("created_at", utcDayStartIso(new Date()))
  ]);
  if (pending.error || today.error) return { error: "Something went wrong. Please try again." };
  if ((pending.count ?? 0) >= MAX_PENDING_SUBMISSIONS) {
    return { error: `You have ${MAX_PENDING_SUBMISSIONS} documents waiting. Wait until the owner checks them.` };
  }
  if ((today.count ?? 0) >= SUBMISSIONS_DAILY_LIMIT) {
    return { error: `You can send up to ${SUBMISSIONS_DAILY_LIMIT} documents a day. Please try again tomorrow.` };
  }

  let inspected;
  try {
    inspected = await inspectStaffDocumentUpload(file);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "That file could not be opened." };
  }

  const id = randomUUID();
  const storagePath = `${staff.restaurantId}/${staff.staffId}/submissions/${id}.${inspected.extension}`;
  const { error: uploadError } = await admin.storage
    .from(STAFF_DOCUMENT_BUCKET)
    .upload(storagePath, inspected.bytes, { contentType: inspected.contentType, upsert: false });
  if (uploadError) return { error: "The upload failed. Please try again." };

  const { error: insertError } = await admin.from("staff_document_submissions").insert({
    id,
    restaurant_id: staff.restaurantId,
    staff_id: staff.staffId,
    document_type: parsed.value.documentType,
    document_label: parsed.value.documentLabel,
    staff_note: parsed.value.staffNote,
    storage_path: storagePath,
    mime_type: inspected.contentType,
    byte_size: inspected.byteSize,
    page_count: inspected.pageCount
  });
  if (insertError) {
    await admin.storage.from(STAFF_DOCUMENT_BUCKET).remove([storagePath]);
    return { error: "Your document could not be sent. Please try again." };
  }
  const { error: logError } = await admin.from("staff_document_file_events").insert({
    restaurant_id: staff.restaurantId,
    staff_id: staff.staffId,
    submission_id: id,
    action: "submitted",
    actor_user_id: null
  });
  if (logError) console.error("WhatsOrder staff document submission log failed", { code: logError.code });

  const restaurantId = staff.restaurantId;
  const staffName = staff.fullName;
  const subjectStaffId = staff.staffId;
  const documentName = submissionDisplayName(parsed.value.documentType === "other"
    ? { document_type: "other", document_label: parsed.value.documentLabel }
    : { document_type: parsed.value.documentType, document_label: null });
  after(async () => {
    try {
      // ID documents are owner matters: owner alert numbers only, never the staff group.
      const [rules, restaurantResult] = await Promise.all([
        getLateRules(restaurantId),
        admin.from("restaurants").select("name,phone_country_code").eq("id", restaurantId).maybeSingle()
      ]);
      const ownerPhones = { alertPhones: rules.alertPhones, alertGroupJid: null };
      if (!(await staffAlertHasTargets(restaurantId, ownerPhones, "owners"))) return;
      const restaurant = (restaurantResult.data ?? null) as { name?: string; phone_country_code?: string | null } | null;
      const restaurantName = restaurant?.name ?? "Staff";
      await sendStaffAlert({
        restaurantId,
        rules: ownerPhones,
        phoneCountryCode: restaurant?.phone_country_code,
        message: documentSubmittedAlert({ staffName, restaurantName, documentName, appUrl: publicAppUrl() }),
        team: {
          kind: "document_submitted",
          title: `📄 ${staffName} sent a document to check`,
          subjectStaffId,
          audience: "owners",
          restaurantName
        }
      });
    } catch {
      // Best effort: the upload is on the Documents page either way.
    }
  });

  revalidatePath(`/staff/${token}`);
  revalidatePath("/admin/staff/documents");
  revalidatePath(`/admin/staff/${staff.staffId}`);
  return { success: "Sent. The owner will check it and add it to your documents." };
}

export async function cancelStaffDocumentSubmissionAction(formData: FormData) {
  const token = field(formData, "token", 80).trim();
  const submissionId = field(formData, "submission_id", 80).trim();
  if (!UUID_PATTERN.test(submissionId)) return;
  const staff = await staffForToken(token);
  if (!staff) return;
  const admin = getSupabaseAdmin();
  if (!admin) return;

  const { data, error } = await admin
    .from("staff_document_submissions")
    .select("id,storage_path")
    .eq("id", submissionId)
    .eq("restaurant_id", staff.restaurantId)
    .eq("staff_id", staff.staffId)
    .eq("status", "pending")
    .maybeSingle();
  if (error) throw new Error("The upload could not be cancelled.");
  if (!data) return;
  const row = data as { id: string; storage_path: string };

  // Mark it cancelled first (only while still pending), then delete the file.
  const { data: updated, error: updateError } = await admin
    .from("staff_document_submissions")
    .update({ status: "cancelled", reviewed_at: new Date().toISOString() })
    .eq("id", submissionId)
    .eq("restaurant_id", staff.restaurantId)
    .eq("staff_id", staff.staffId)
    .eq("status", "pending")
    .select("id");
  if (updateError) throw new Error("The upload could not be cancelled.");
  if (!updated || updated.length === 0) return;
  if (row.storage_path.startsWith(`${staff.restaurantId}/${staff.staffId}/submissions/`)) {
    const { error: removeError } = await admin.storage.from(STAFF_DOCUMENT_BUCKET).remove([row.storage_path]);
    if (removeError) console.error("WhatsOrder staff document cancel: object removal failed", { message: removeError.message });
  }
  await admin.from("staff_document_file_events").insert({
    restaurant_id: staff.restaurantId,
    staff_id: staff.staffId,
    submission_id: submissionId,
    action: "submission_cancelled",
    actor_user_id: null
  });

  revalidatePath(`/staff/${token}`);
  revalidatePath("/admin/staff/documents");
  revalidatePath(`/admin/staff/${staff.staffId}`);
}

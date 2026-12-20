// Documents staff upload from their private staff page, waiting for an owner
// to approve or reject (staff/admin path). Pure helpers shared by the staff
// page, the dashboard and tests. Keep this file free of server-only imports.

import {
  STAFF_DOCUMENT_LABELS,
  STAFF_DOCUMENT_TYPES,
  type StaffDocumentType
} from "@/lib/staff";

/** Uploads a staff member can have waiting at once. */
export const MAX_PENDING_SUBMISSIONS = 5;
/** Uploads a staff member can send per day (UTC), approved or not. */
export const SUBMISSIONS_DAILY_LIMIT = 10;

export const SUBMISSION_STATUSES = ["pending", "approved", "rejected", "cancelled"] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];

export type StaffDocumentSubmission = {
  id: string;
  restaurant_id: string;
  staff_id: string;
  document_type: StaffDocumentType;
  document_label: string | null;
  staff_note: string | null;
  mime_type: "image/webp" | "application/pdf";
  byte_size: number;
  page_count: number;
  status: SubmissionStatus;
  review_note: string | null;
  reviewed_at: string | null;
  document_id: string | null;
  created_at: string;
};

export const SUBMISSION_COLUMNS =
  "id,restaurant_id,staff_id,document_type,document_label,staff_note,mime_type,byte_size,page_count,status,review_note,reviewed_at,document_id,created_at";

/** What the staff member sees about their own upload. */
export const SUBMISSION_STATUS_LABELS: Record<SubmissionStatus, string> = {
  pending: "Waiting for the owner to check",
  approved: "Added to your documents",
  rejected: "Not accepted",
  cancelled: "Cancelled"
};

export function submissionDisplayName(submission: Pick<StaffDocumentSubmission, "document_type" | "document_label">) {
  if (submission.document_type === "other" && submission.document_label?.trim()) {
    return submission.document_label.trim();
  }
  return STAFF_DOCUMENT_LABELS[submission.document_type];
}

export type SubmissionInput = {
  documentType: StaffDocumentType;
  documentLabel: string | null;
  staffNote: string | null;
};

export function validateSubmissionInput(raw: {
  documentType: string;
  documentLabel: string;
  staffNote: string;
}): { ok: true; value: SubmissionInput } | { ok: false; error: string } {
  const type = raw.documentType.trim();
  if (!(STAFF_DOCUMENT_TYPES as ReadonlyArray<string>).includes(type)) {
    return { ok: false, error: "Choose which document this is." };
  }
  const label = raw.documentLabel.trim().slice(0, 80);
  if (type === "other" && !label) return { ok: false, error: "Write the name of the document." };
  const note = raw.staffNote.trim().slice(0, 200);
  return {
    ok: true,
    value: {
      documentType: type as StaffDocumentType,
      documentLabel: type === "other" ? label : null,
      staffNote: note || null
    }
  };
}

/** Rejection reasons owners pick most often; free text is allowed too. */
export const COMMON_REJECTION_REASONS = [
  "Photo is blurry. Please take it again in good light.",
  "Part of the document is cut off. Please show all four corners.",
  "This document has expired. Please send the renewed one.",
  "Wrong document. Please check which one was asked for."
] as const;

/** WhatsApp/alert text for owners. Names and document kinds only, never numbers. */
export function documentSubmittedAlert(input: {
  staffName: string;
  restaurantName: string;
  documentName: string;
  appUrl: string;
}): string {
  const link = `${input.appUrl.replace(/\/+$/, "")}/admin/staff/documents`;
  return `📄 ${input.restaurantName}: ${input.staffName} sent their ${input.documentName} for you to check. Review it in Staff: ${link}`;
}

/** WhatsApp to the staff member when their upload is not accepted. */
export function submissionRejectedMessage(input: {
  staffName: string;
  restaurantName: string;
  documentName: string;
  reason: string;
}): string {
  const firstName = input.staffName.trim().split(/\s+/)[0] || input.staffName;
  return [
    `Hi ${firstName}, the ${input.documentName} you sent to ${input.restaurantName} was not accepted.`,
    `Reason: ${input.reason}`,
    "",
    "Please send it again from your staff page."
  ].join("\n");
}

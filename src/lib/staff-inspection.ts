// Inspection pack (staff/admin path): what a municipality food inspector
// asks to see for each food handler, ready to show or print. Pure helpers,
// free of server-only imports.

import {
  currentDocumentIds,
  daysUntil,
  type StaffDocument,
  type StaffMember
} from "@/lib/staff";

/** The documents an inspector checks for every food handler. */
export const INSPECTION_DOCUMENT_TYPES = ["health_card", "food_safety_cert"] as const;
export type InspectionDocumentType = (typeof INSPECTION_DOCUMENT_TYPES)[number];

/** A card expiring within this many days is shown as "renew soon". */
export const INSPECTION_RENEW_SOON_DAYS = 30;

export type InspectionStatus = "valid" | "renew_soon" | "expired" | "missing";

export const INSPECTION_STATUS_LABELS: Record<InspectionStatus, string> = {
  valid: "Valid",
  renew_soon: "Renew soon",
  expired: "Expired",
  missing: "Missing"
};

export type InspectionCheck = {
  status: InspectionStatus;
  document: Pick<StaffDocument, "id" | "document_number" | "expires_on"> | null;
  days: number | null;
};

export type InspectionRow = {
  member: Pick<StaffMember, "id" | "full_name" | "job_title">;
  onDuty: "clocked_in" | "rostered" | null;
  checks: Record<InspectionDocumentType, InspectionCheck>;
  /** Both documents on file and in date today. */
  ready: boolean;
};

export type InspectionPack = {
  rows: InspectionRow[];
  total: number;
  ready: number;
  needsAttention: number;
};

type PackMember = Pick<StaffMember, "id" | "full_name" | "job_title" | "status" | "document_profile">;
type PackDocument = Pick<
  StaffDocument,
  "id" | "staff_id" | "document_type" | "document_label" | "document_number" | "expires_on"
>;

function check(doc: PackDocument | undefined, today: string): InspectionCheck {
  if (!doc) return { status: "missing", document: null, days: null };
  const document = { id: doc.id, document_number: doc.document_number, expires_on: doc.expires_on };
  if (!doc.expires_on) return { status: "valid", document, days: null };
  const days = daysUntil(doc.expires_on, today);
  if (days < 0) return { status: "expired", document, days };
  if (days <= INSPECTION_RENEW_SOON_DAYS) return { status: "renew_soon", document, days };
  return { status: "valid", document, days };
}

/**
 * Food handlers who work here now, with the current copy of each inspection
 * document. Those not ready come first, then those on duty, then by name.
 * With `onDutyOnly`, only staff clocked in or rostered today are listed.
 */
export function buildInspectionPack(input: {
  staff: ReadonlyArray<PackMember>;
  documents: ReadonlyArray<PackDocument>;
  today: string;
  clockedIn: ReadonlySet<string>;
  rostered: ReadonlySet<string>;
  onDutyOnly?: boolean;
}): InspectionPack {
  const current = currentDocumentIds(input.documents);
  const latest = new Map<string, PackDocument>();
  for (const doc of input.documents) {
    if (current.has(doc.id) && (INSPECTION_DOCUMENT_TYPES as ReadonlyArray<string>).includes(doc.document_type)) {
      latest.set(`${doc.staff_id}:${doc.document_type}`, doc);
    }
  }

  const rows: InspectionRow[] = input.staff
    .filter((member) => member.status !== "left" && member.document_profile === "food_handler")
    .map((member) => {
      const onDuty = input.clockedIn.has(member.id) ? "clocked_in" : input.rostered.has(member.id) ? "rostered" : null;
      const checks = {
        health_card: check(latest.get(`${member.id}:health_card`), input.today),
        food_safety_cert: check(latest.get(`${member.id}:food_safety_cert`), input.today)
      };
      const ready = Object.values(checks).every((item) => item.status === "valid" || item.status === "renew_soon");
      return {
        member: { id: member.id, full_name: member.full_name, job_title: member.job_title },
        onDuty,
        checks,
        ready
      } satisfies InspectionRow;
    })
    .filter((row) => !input.onDutyOnly || row.onDuty !== null)
    .sort(
      (a, b) =>
        Number(a.ready) - Number(b.ready) ||
        Number(b.onDuty !== null) - Number(a.onDuty !== null) ||
        a.member.full_name.localeCompare(b.member.full_name)
    );

  const ready = rows.filter((row) => row.ready).length;
  return { rows, total: rows.length, ready, needsAttention: rows.length - ready };
}

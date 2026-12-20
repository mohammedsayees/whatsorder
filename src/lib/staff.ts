// Staff management (staff/admin path). Pure helpers shared by the dashboard,
// the private staff link page and tests. Keep this file free of server-only
// imports.

import type { RestaurantAdminSession } from "@/lib/super-admin-auth";

type Role = RestaurantAdminSession["role"];

/** Who may open the Staff section and manage profiles, documents and links. */
export const STAFF_MANAGEMENT_ROLES = ["restaurant_admin", "owner", "manager"] as const satisfies ReadonlyArray<Role>;

/** Who may see or change salary and bank details: the restaurant's owners only. */
export const STAFF_SALARY_ROLES = ["restaurant_admin", "owner"] as const satisfies ReadonlyArray<Role>;

/**
 * Who may upload, view or delete scans of staff documents (Emirates ID,
 * passport…): the restaurant's owners only, like salaries.
 */
export const STAFF_DOCUMENT_FILE_ROLES = STAFF_SALARY_ROLES;

export function canManageStaff(role: string): boolean {
  return (STAFF_MANAGEMENT_ROLES as ReadonlyArray<string>).includes(role);
}

export function canViewStaffSalaries(role: string): boolean {
  return (STAFF_SALARY_ROLES as ReadonlyArray<string>).includes(role);
}

export function canViewStaffDocumentFiles(role: string): boolean {
  return (STAFF_DOCUMENT_FILE_ROLES as ReadonlyArray<string>).includes(role);
}

export const STAFF_STATUSES = ["active", "on_notice", "left"] as const;
export type StaffStatus = (typeof STAFF_STATUSES)[number];

export const STAFF_STATUS_LABELS: Record<StaffStatus, string> = {
  active: "Active",
  on_notice: "On notice",
  left: "Left"
};

export const EMPLOYMENT_TYPES = ["full_time", "part_time"] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  full_time: "Full time",
  part_time: "Part time"
};

export const STAFF_DOCUMENT_TYPES = [
  "emirates_id",
  "passport",
  "visa",
  "labour_card",
  "labour_contract",
  "health_card",
  "food_safety_cert",
  "health_insurance",
  "medical_fitness",
  "iloe",
  "driving_licence",
  "vehicle_registration",
  "rider_permit",
  "other"
] as const;
export type StaffDocumentType = (typeof STAFF_DOCUMENT_TYPES)[number];

export const STAFF_DOCUMENT_LABELS: Record<StaffDocumentType, string> = {
  emirates_id: "Emirates ID",
  passport: "Passport",
  visa: "Residence visa",
  labour_card: "Labour card / work permit",
  labour_contract: "Labour contract (MoHRE)",
  health_card: "Health card (food handler)",
  food_safety_cert: "Food safety training certificate",
  health_insurance: "Health insurance card",
  medical_fitness: "Medical fitness certificate",
  iloe: "Unemployment insurance (ILOE)",
  driving_licence: "Driving licence",
  vehicle_registration: "Vehicle registration (mulkiya)",
  rider_permit: "Delivery rider permit / training",
  other: "Other document"
};

/**
 * Which set of documents a staff member is expected to have. Chosen on the
 * profile; drives the "documents on file" checklist.
 */
export const STAFF_DOCUMENT_PROFILES = ["food_handler", "rider", "office", "none"] as const;
export type StaffDocumentProfile = (typeof STAFF_DOCUMENT_PROFILES)[number];

export const STAFF_DOCUMENT_PROFILE_LABELS: Record<StaffDocumentProfile, string> = {
  food_handler: "Food handler (kitchen, counter, service)",
  rider: "Delivery rider",
  office: "Office / non-food role",
  none: "No checklist (e.g. partner, UAE national)"
};

const CORE_DOCUMENTS = [
  "emirates_id",
  "passport",
  "labour_card",
  "labour_contract",
  "health_insurance"
] as const satisfies ReadonlyArray<StaffDocumentType>;

/** Documents usually kept on file for each kind of role in a UAE cafe. */
export const REQUIRED_STAFF_DOCUMENTS: Record<StaffDocumentProfile, ReadonlyArray<StaffDocumentType>> = {
  food_handler: [...CORE_DOCUMENTS, "health_card", "food_safety_cert"],
  rider: [...CORE_DOCUMENTS, "driving_licence", "rider_permit"],
  office: CORE_DOCUMENTS,
  none: []
};

export function parseDocumentProfile(value: string | null | undefined): StaffDocumentProfile {
  return (STAFF_DOCUMENT_PROFILES as ReadonlyArray<string>).includes(String(value ?? ""))
    ? (value as StaffDocumentProfile)
    : "food_handler";
}

export const PAY_BASES = ["monthly", "daily", "hourly"] as const;
export type PayBasis = (typeof PAY_BASES)[number];

export const PAY_BASIS_LABELS: Record<PayBasis, string> = {
  monthly: "Monthly",
  daily: "Daily",
  hourly: "Hourly"
};

export type StaffMember = {
  id: string;
  restaurant_id: string;
  full_name: string;
  phone: string;
  job_title: string | null;
  employment_type: EmploymentType;
  joining_date: string;
  probation_end_date: string | null;
  status: StaffStatus;
  leaving_date: string | null;
  notes: string | null;
  /** Usual day off, ISO weekday (1 = Monday … 7 = Sunday). */
  weekly_day_off: number | null;
  /** False when they are not paid through payroll (e.g. a partner). */
  on_payroll: boolean;
  /** Which documents checklist applies to them. */
  document_profile: StaffDocumentProfile;
  user_id: string | null;
  rider_id: string | null;
  created_at: string;
};

export type StaffDocument = {
  id: string;
  restaurant_id: string;
  staff_id: string;
  document_type: StaffDocumentType;
  document_label: string | null;
  document_number: string | null;
  issued_on: string | null;
  expires_on: string | null;
  note: string | null;
};

export type StaffDocumentFile = {
  id: string;
  restaurant_id: string;
  staff_id: string;
  document_id: string;
  mime_type: "image/webp" | "application/pdf";
  byte_size: number;
  page_count: number;
  created_at: string;
};

/** Front and back of a card, plus a couple of extra pages. */
export const MAX_FILES_PER_STAFF_DOCUMENT = 4;

/** Scans are deleted this many days after a staff member's last working day. */
export const STAFF_DOCUMENT_FILE_RETENTION_DAYS = 90;

/** Show only the last four characters of an ID or passport number. */
export function maskDocumentNumber(value: string | null): string | null {
  const compact = (value ?? "").replace(/\s+/g, "");
  if (!compact) return null;
  if (compact.length <= 4) return "••••";
  return `•••• ${compact.slice(-4)}`;
}

export function fileSizeLabel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export type StaffCompensation = {
  staff_id: string;
  restaurant_id: string;
  pay_basis: PayBasis;
  basic_amount: number;
  housing_allowance: number;
  transport_allowance: number;
  other_allowance: number;
  bank_name: string | null;
  iban: string | null;
  effective_from: string | null;
};

/** Documents expiring within this many days are flagged for renewal. */
export const DOCUMENT_EXPIRY_WARNING_DAYS = 60;

/** Reminder stages, in days before expiry (most urgent first). */
export const DOCUMENT_EXPIRY_STAGES = [7, 30, 60] as const;
export type DocumentExpiryStage = "expired" | 7 | 30 | 60;

export type DocumentExpiryState = "none" | "valid" | "expiring" | "expired";

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar date as YYYY-MM-DD, or null. */
export function parseDateKey(value: string | null | undefined): string | null {
  const match = DATE_KEY.exec(String(value ?? "").trim());
  if (!match) return null;
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (
    date.getUTCFullYear() !== Number(y) ||
    date.getUTCMonth() !== Number(m) - 1 ||
    date.getUTCDate() !== Number(d)
  ) {
    return null;
  }
  return `${y}-${m}-${d}`;
}

function dayNumber(dateKey: string) {
  const [y, m, d] = dateKey.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** Whole days from `today` to `dateKey` (negative when in the past). */
export function daysUntil(dateKey: string, today: string): number {
  return dayNumber(dateKey) - dayNumber(today);
}

export function documentExpiryState(
  expiresOn: string | null,
  today: string,
  warningDays = DOCUMENT_EXPIRY_WARNING_DAYS
): DocumentExpiryState {
  if (!expiresOn) return "none";
  const days = daysUntil(expiresOn, today);
  if (days < 0) return "expired";
  if (days <= warningDays) return "expiring";
  return "valid";
}

/** Which reminder stage a document is in, or null when it is not due yet. */
export function documentExpiryStage(days: number): DocumentExpiryStage | null {
  if (days < 0) return "expired";
  for (const stage of DOCUMENT_EXPIRY_STAGES) {
    if (days <= stage) return stage;
  }
  return null;
}

export function documentExpiryStageLabel(stage: DocumentExpiryStage): string {
  return stage === "expired" ? "Expired" : `Within ${stage} days`;
}

/** Red for expired or due within a week, amber otherwise. */
export function isUrgentStage(stage: DocumentExpiryStage | null): boolean {
  return stage === "expired" || stage === 7;
}

export function documentDisplayName(doc: Pick<StaffDocument, "document_type" | "document_label">) {
  if (doc.document_type === "other" && doc.document_label?.trim()) {
    return doc.document_label.trim();
  }
  return STAFF_DOCUMENT_LABELS[doc.document_type];
}

export function expiryPhrase(expiresOn: string, today: string): string {
  const days = daysUntil(expiresOn, today);
  if (days < -1) return `expired ${-days} days ago`;
  if (days === -1) return "expired yesterday";
  if (days === 0) return "expires today";
  if (days === 1) return "expires tomorrow";
  return `expires in ${days} days`;
}

type DocumentKeyFields = Pick<StaffDocument, "id" | "staff_id" | "document_type" | "document_label" | "expires_on">;

function documentKey(doc: DocumentKeyFields) {
  const label = doc.document_type === "other" ? (doc.document_label ?? "").trim().toLowerCase() : "";
  return `${doc.staff_id}:${doc.document_type}:${label}`;
}

/**
 * True when `a` is the more current copy: a later expiry wins, and a dated copy
 * beats an undated one, so a copy added without a date never hides an alert.
 */
function isNewer(a: DocumentKeyFields, b: DocumentKeyFields) {
  if (a.expires_on === b.expires_on) return a.id > b.id;
  if (!a.expires_on) return false;
  if (!b.expires_on) return true;
  return a.expires_on > b.expires_on;
}

/**
 * The current copy of each document per staff member. A renewal is added as
 * a new document, so an older copy of the same type is "replaced" and no
 * longer raises alerts. Returns the ids of the current copies.
 */
export function currentDocumentIds(documents: ReadonlyArray<DocumentKeyFields>): Set<string> {
  const latest = new Map<string, DocumentKeyFields>();
  for (const doc of documents) {
    const key = documentKey(doc);
    const existing = latest.get(key);
    if (!existing || isNewer(doc, existing)) latest.set(key, doc);
  }
  return new Set([...latest.values()].map((doc) => doc.id));
}

export type DocumentAlert = {
  document: StaffDocument;
  staff: Pick<StaffMember, "id" | "full_name">;
  state: "expiring" | "expired";
  stage: DocumentExpiryStage;
  days: number;
};

/**
 * Documents that need renewal, for staff who still work here, most urgent
 * first. Staff who have left, and copies replaced by a renewal, are ignored.
 */
export function documentAlerts(
  staff: ReadonlyArray<Pick<StaffMember, "id" | "full_name" | "status">>,
  documents: ReadonlyArray<StaffDocument>,
  today: string,
  warningDays = DOCUMENT_EXPIRY_WARNING_DAYS
): DocumentAlert[] {
  const current = new Map(
    staff.filter((member) => member.status !== "left").map((member) => [member.id, member])
  );
  const latest = currentDocumentIds(documents);
  const alerts: DocumentAlert[] = [];
  for (const document of documents) {
    const member = current.get(document.staff_id);
    if (!member || !document.expires_on || !latest.has(document.id)) continue;
    const state = documentExpiryState(document.expires_on, today, warningDays);
    if (state === "expiring" || state === "expired") {
      const days = daysUntil(document.expires_on, today);
      alerts.push({
        document,
        staff: { id: member.id, full_name: member.full_name },
        state,
        stage: documentExpiryStage(days) ?? 60,
        days
      });
    }
  }
  return alerts.sort((a, b) => a.days - b.days || a.staff.full_name.localeCompare(b.staff.full_name));
}

export type DocumentChecklistItem = {
  type: StaffDocumentType;
  /** missing: nothing on file; expired: the current copy has expired. */
  status: "ok" | "missing" | "expired";
  document: Pick<StaffDocument, "id" | "expires_on"> | null;
};

/** The required documents for a profile, and whether each one is on file and in date. */
export function documentChecklist(
  profile: StaffDocumentProfile,
  documents: ReadonlyArray<Pick<StaffDocument, "id" | "staff_id" | "document_type" | "document_label" | "expires_on">>,
  today: string
): DocumentChecklistItem[] {
  const latest = currentDocumentIds(documents);
  const byType = new Map<StaffDocumentType, (typeof documents)[number]>();
  for (const doc of documents) {
    if (latest.has(doc.id) && doc.document_type !== "other") byType.set(doc.document_type, doc);
  }
  return REQUIRED_STAFF_DOCUMENTS[profile].map((type) => {
    const doc = byType.get(type) ?? null;
    if (!doc) return { type, status: "missing", document: null };
    const expired = doc.expires_on !== null && daysUntil(doc.expires_on, today) < 0;
    return { type, status: expired ? "expired" : "ok", document: { id: doc.id, expires_on: doc.expires_on } };
  });
}

export type DocumentChecklistSummary = { required: number; onFile: number; missing: StaffDocumentType[] };

export function summarizeChecklist(items: ReadonlyArray<DocumentChecklistItem>): DocumentChecklistSummary {
  return {
    required: items.length,
    onFile: items.filter((item) => item.status === "ok").length,
    missing: items.filter((item) => item.status === "missing").map((item) => item.type)
  };
}

/** Completed years and months of service up to `today`. */
export function serviceLength(joiningDate: string, today: string): { years: number; months: number } {
  const [jy, jm, jd] = joiningDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  let months = (ty - jy) * 12 + (tm - jm);
  if (td < jd) months -= 1;
  months = Math.max(0, months);
  return { years: Math.floor(months / 12), months: months % 12 };
}

export function serviceLengthLabel(joiningDate: string, today: string): string {
  if (daysUntil(joiningDate, today) > 0) return "Starts soon";
  const { years, months } = serviceLength(joiningDate, today);
  const parts: string[] = [];
  if (years) parts.push(`${years} yr${years === 1 ? "" : "s"}`);
  if (months) parts.push(`${months} mo`);
  return parts.length ? parts.join(" ") : "Under 1 mo";
}

/** UAE IBAN-style: two letters, then 13–32 letters/digits, spaces removed. */
export function normalizeIban(value: string): string | null {
  const compact = value.replace(/\s+/g, "").toUpperCase();
  if (!compact) return null;
  return /^[A-Z]{2}[0-9A-Z]{13,32}$/.test(compact) ? compact : "invalid";
}

/** Show only the last four characters of an IBAN. */
export function maskIban(iban: string | null): string {
  if (!iban) return "–";
  return `•••• ${iban.slice(-4)}`;
}

export function monthlyGross(comp: Pick<
  StaffCompensation,
  "basic_amount" | "housing_allowance" | "transport_allowance" | "other_allowance"
>): number {
  const fils =
    Math.round(Number(comp.basic_amount) * 100) +
    Math.round(Number(comp.housing_allowance) * 100) +
    Math.round(Number(comp.transport_allowance) * 100) +
    Math.round(Number(comp.other_allowance) * 100);
  return fils / 100;
}

/** A non-negative money amount with at most 2 decimals; blank means 0. */
export function parseStaffMoney(value: string): number | null {
  const trimmed = value.replace(/,/g, "").trim();
  if (!trimmed) return 0;
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(trimmed)) return null;
  return Number(trimmed);
}

export type StaffProfileInput = {
  full_name: string;
  phone: string;
  job_title: string | null;
  employment_type: EmploymentType;
  joining_date: string;
  probation_end_date: string | null;
  status: StaffStatus;
  leaving_date: string | null;
  notes: string | null;
  weekly_day_off: number | null;
  document_profile: StaffDocumentProfile;
};

/**
 * Validate the profile form. `phone` must already be normalized to digits
 * with country code.
 */
export function validateStaffProfile(
  raw: Omit<Record<keyof StaffProfileInput, string>, "weekly_day_off" | "document_profile"> & {
    weekly_day_off?: string;
    document_profile?: string;
  }
): { ok: true; value: StaffProfileInput } | { ok: false; error: string } {
  const fullName = raw.full_name.trim();
  if (!fullName) return { ok: false, error: "Enter the staff member's name." };
  if (fullName.length > 120) return { ok: false, error: "The name is too long." };
  if (!/^\d{7,15}$/.test(raw.phone)) {
    return { ok: false, error: "Enter a valid WhatsApp number with country code." };
  }
  const joining = parseDateKey(raw.joining_date);
  if (!joining) return { ok: false, error: "Enter the joining date." };

  const probationRaw = raw.probation_end_date.trim();
  const probation = probationRaw ? parseDateKey(probationRaw) : null;
  if (probationRaw && !probation) return { ok: false, error: "Enter a valid probation end date." };
  if (probation && probation < joining) {
    return { ok: false, error: "Probation cannot end before the joining date." };
  }

  const status = (STAFF_STATUSES as ReadonlyArray<string>).includes(raw.status)
    ? (raw.status as StaffStatus)
    : "active";
  const employment = (EMPLOYMENT_TYPES as ReadonlyArray<string>).includes(raw.employment_type)
    ? (raw.employment_type as EmploymentType)
    : "full_time";

  const leavingRaw = raw.leaving_date.trim();
  const leaving = leavingRaw ? parseDateKey(leavingRaw) : null;
  if (leavingRaw && !leaving) return { ok: false, error: "Enter a valid last working day." };
  if (leaving && leaving < joining) {
    return { ok: false, error: "The last working day cannot be before the joining date." };
  }
  if (status === "left" && !leaving) {
    return { ok: false, error: "Enter the last working day for staff who have left." };
  }

  const dayOffRaw = (raw.weekly_day_off ?? "").trim();
  const dayOff = dayOffRaw ? Number(dayOffRaw) : null;
  if (dayOff !== null && !(Number.isInteger(dayOff) && dayOff >= 1 && dayOff <= 7)) {
    return { ok: false, error: "Choose a valid day off." };
  }

  const jobTitle = raw.job_title.trim().slice(0, 80);
  const notes = raw.notes.trim().slice(0, 1000);
  return {
    ok: true,
    value: {
      full_name: fullName,
      phone: raw.phone,
      job_title: jobTitle || null,
      employment_type: employment,
      joining_date: joining,
      probation_end_date: probation,
      status,
      leaving_date: leaving,
      notes: notes || null,
      weekly_day_off: dayOff,
      document_profile: parseDocumentProfile(raw.document_profile)
    }
  };
}

/** The WhatsApp message carrying a staff member's private link. */
export function buildStaffLinkMessage(input: {
  staffName: string;
  restaurantName: string;
  url: string;
}): string {
  const firstName = input.staffName.trim().split(/\s+/)[0] || input.staffName;
  return [
    `Hi ${firstName}, this is your personal staff page for ${input.restaurantName}:`,
    input.url,
    "",
    "Open it on your own phone. It locks to the first phone that opens it, so please don't share it.",
    "",
    "Then use *Get the staff app* at the top of the page to add it to your home screen, so it opens like an app."
  ].join("\n");
}

import "server-only";

import { getRestaurantDateKey } from "@/lib/date-time";
import {
  documentAlerts,
  type DocumentAlert,
  type StaffCompensation,
  type StaffDocument,
  type StaffDocumentFile,
  type StaffMember
} from "@/lib/staff";
import { SUBMISSION_COLUMNS, type StaffDocumentSubmission } from "@/lib/staff-document-submissions";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { RestaurantLocalization } from "@/lib/types";

// Dashboard reads for the Staff section. Callers must already have checked
// the session's role; every query is scoped by the session's restaurant_id.

const STAFF_COLUMNS =
  "id,restaurant_id,full_name,phone,job_title,employment_type,joining_date,probation_end_date,status,leaving_date,notes,weekly_day_off,on_payroll,document_profile,user_id,rider_id,created_at";
const DOCUMENT_COLUMNS =
  "id,restaurant_id,staff_id,document_type,document_label,document_number,issued_on,expires_on,note";
const FILE_COLUMNS = "id,restaurant_id,staff_id,document_id,mime_type,byte_size,page_count,created_at";
const COMPENSATION_COLUMNS =
  "staff_id,restaurant_id,pay_basis,basic_amount,housing_allowance,transport_allowance,other_allowance,bank_name,iban,effective_from";

export type StaffLinkStatus = "none" | "waiting" | "active";

export type StaffLinkInfo = {
  status: StaffLinkStatus;
  createdAt: string | null;
  boundAt: string | null;
  lastSeenAt: string | null;
};

type LinkRow = {
  staff_id: string;
  created_at: string;
  device_bound_at: string | null;
  last_seen_at: string | null;
};

function toLinkInfo(row: LinkRow | undefined): StaffLinkInfo {
  if (!row) return { status: "none", createdAt: null, boundAt: null, lastSeenAt: null };
  return {
    status: row.device_bound_at ? "active" : "waiting",
    createdAt: row.created_at,
    boundAt: row.device_bound_at,
    lastSeenAt: row.last_seen_at
  };
}

function requireAdmin() {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("Staff records are unavailable.");
  return admin;
}

/** Today's date (YYYY-MM-DD) in the restaurant's time zone. */
export function staffToday(restaurant: Partial<RestaurantLocalization> | null) {
  return getRestaurantDateKey(new Date(), restaurant);
}

export async function getStaffDirectory(restaurantId: string) {
  const admin = requireAdmin();
  const [staffResult, documentResult, linkResult] = await Promise.all([
    admin
      .from("staff_members")
      .select(STAFF_COLUMNS)
      .eq("restaurant_id", restaurantId)
      .order("full_name", { ascending: true })
      .limit(500),
    admin
      .from("staff_documents")
      .select(DOCUMENT_COLUMNS)
      .eq("restaurant_id", restaurantId)
      .limit(3000),
    admin
      .from("staff_portal_links")
      .select("staff_id,created_at,device_bound_at,last_seen_at")
      .eq("restaurant_id", restaurantId)
      .limit(500)
  ]);
  if (staffResult.error || documentResult.error || linkResult.error) {
    throw new Error("Staff records could not be loaded.");
  }
  const links = new Map(((linkResult.data ?? []) as LinkRow[]).map((row) => [row.staff_id, row]));
  const staff = (staffResult.data ?? []) as StaffMember[];
  return {
    staff,
    documents: (documentResult.data ?? []) as StaffDocument[],
    linkFor: (staffId: string) => toLinkInfo(links.get(staffId))
  };
}

export async function getStaffMemberDetail(
  restaurantId: string,
  staffId: string,
  options: { includeCompensation: boolean }
) {
  const admin = requireAdmin();
  const [memberResult, documentResult, linkResult, compensationResult, fileResult, submissionResult] = await Promise.all([
    admin
      .from("staff_members")
      .select(STAFF_COLUMNS)
      .eq("restaurant_id", restaurantId)
      .eq("id", staffId)
      .maybeSingle(),
    admin
      .from("staff_documents")
      .select(DOCUMENT_COLUMNS)
      .eq("restaurant_id", restaurantId)
      .eq("staff_id", staffId)
      .order("expires_on", { ascending: true, nullsFirst: false }),
    admin
      .from("staff_portal_links")
      .select("staff_id,created_at,device_bound_at,last_seen_at")
      .eq("restaurant_id", restaurantId)
      .eq("staff_id", staffId)
      .maybeSingle(),
    options.includeCompensation
      ? admin
          .from("staff_compensation")
          .select(COMPENSATION_COLUMNS)
          .eq("restaurant_id", restaurantId)
          .eq("staff_id", staffId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    // File metadata only (no paths). Callers show scans to owners and just a
    // count to managers.
    admin
      .from("staff_document_files")
      .select(FILE_COLUMNS)
      .eq("restaurant_id", restaurantId)
      .eq("staff_id", staffId)
      .order("created_at", { ascending: true })
      .limit(200),
    admin
      .from("staff_document_submissions")
      .select(SUBMISSION_COLUMNS)
      .eq("restaurant_id", restaurantId)
      .eq("staff_id", staffId)
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(20)
  ]);
  if (
    memberResult.error ||
    documentResult.error ||
    linkResult.error ||
    compensationResult.error ||
    fileResult.error ||
    submissionResult.error
  ) {
    throw new Error("Staff record could not be loaded.");
  }
  if (!memberResult.data) return null;
  const compensation = compensationResult.data as StaffCompensation | null;
  return {
    member: memberResult.data as StaffMember,
    documents: (documentResult.data ?? []) as StaffDocument[],
    files: (fileResult.data ?? []) as StaffDocumentFile[],
    pendingSubmissions: (submissionResult.data ?? []) as StaffDocumentSubmission[],
    link: toLinkInfo((linkResult.data ?? undefined) as LinkRow | undefined),
    compensation: compensation
      ? {
          ...compensation,
          basic_amount: Number(compensation.basic_amount),
          housing_allowance: Number(compensation.housing_allowance),
          transport_allowance: Number(compensation.transport_allowance),
          other_allowance: Number(compensation.other_allowance)
        }
      : null
  };
}

/**
 * Documents expiring within the warning window (or already expired) for staff
 * who still work here. Used by the dashboard notice. Reads every document so
 * an older copy replaced by a renewal does not raise an alert.
 */
export async function getStaffDocumentAlerts(
  restaurant: Partial<RestaurantLocalization> & { id: string }
): Promise<DocumentAlert[]> {
  const admin = requireAdmin();
  const today = staffToday(restaurant);
  const [documentResult, staffResult] = await Promise.all([
    admin
      .from("staff_documents")
      .select(DOCUMENT_COLUMNS)
      .eq("restaurant_id", restaurant.id)
      .limit(3000),
    admin
      .from("staff_members")
      .select("id,full_name,status")
      .eq("restaurant_id", restaurant.id)
      .neq("status", "left")
      .limit(500)
  ]);
  if (documentResult.error) throw new Error("Staff documents could not be loaded.");
  if (staffResult.error) throw new Error("Staff records could not be loaded.");
  return documentAlerts(
    (staffResult.data ?? []) as Pick<StaffMember, "id" | "full_name" | "status">[],
    (documentResult.data ?? []) as StaffDocument[],
    today
  );
}

export type PendingSubmissionRow = StaffDocumentSubmission & { staff_name: string };

/** Uploads from staff waiting for an owner, oldest first, for current staff. */
export async function getPendingDocumentSubmissions(restaurantId: string): Promise<PendingSubmissionRow[]> {
  const admin = requireAdmin();
  const [submissionResult, staffResult] = await Promise.all([
    admin
      .from("staff_document_submissions")
      .select(SUBMISSION_COLUMNS)
      .eq("restaurant_id", restaurantId)
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(200),
    admin
      .from("staff_members")
      .select("id,full_name,status")
      .eq("restaurant_id", restaurantId)
      .neq("status", "left")
      .limit(500)
  ]);
  if (submissionResult.error || staffResult.error) throw new Error("Staff uploads could not be loaded.");
  const names = new Map(
    ((staffResult.data ?? []) as Pick<StaffMember, "id" | "full_name">[]).map((member) => [member.id, member.full_name])
  );
  return ((submissionResult.data ?? []) as StaffDocumentSubmission[])
    .filter((submission) => names.has(submission.staff_id))
    .map((submission) => ({ ...submission, staff_name: names.get(submission.staff_id) as string }));
}

/** For each document with scans, the id of its first scan (metadata only, no paths). */
export async function getFirstScanByDocument(restaurantId: string): Promise<Map<string, string>> {
  const admin = requireAdmin();
  const { data, error } = await admin
    .from("staff_document_files")
    .select("id,document_id")
    .eq("restaurant_id", restaurantId)
    .order("created_at", { ascending: true })
    .limit(3000);
  if (error) throw new Error("Document scans could not be loaded.");
  const first = new Map<string, string>();
  for (const row of (data ?? []) as { id: string; document_id: string }[]) {
    if (!first.has(row.document_id)) first.set(row.document_id, row.id);
  }
  return first;
}

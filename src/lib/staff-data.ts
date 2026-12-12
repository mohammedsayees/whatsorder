import "server-only";

import { getRestaurantDateKey } from "@/lib/date-time";
import {
  DOCUMENT_EXPIRY_WARNING_DAYS,
  documentAlerts,
  type DocumentAlert,
  type StaffCompensation,
  type StaffDocument,
  type StaffMember
} from "@/lib/staff";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { RestaurantLocalization } from "@/lib/types";

// Dashboard reads for the Staff section. Callers must already have checked
// the session's role; every query is scoped by the session's restaurant_id.

const STAFF_COLUMNS =
  "id,restaurant_id,full_name,phone,job_title,employment_type,joining_date,probation_end_date,status,leaving_date,notes,weekly_day_off,on_payroll,user_id,rider_id,created_at";
const DOCUMENT_COLUMNS =
  "id,restaurant_id,staff_id,document_type,document_label,document_number,issued_on,expires_on,note";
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
  const [memberResult, documentResult, linkResult, compensationResult] = await Promise.all([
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
      : Promise.resolve({ data: null, error: null })
  ]);
  if (memberResult.error || documentResult.error || linkResult.error || compensationResult.error) {
    throw new Error("Staff record could not be loaded.");
  }
  if (!memberResult.data) return null;
  const compensation = compensationResult.data as StaffCompensation | null;
  return {
    member: memberResult.data as StaffMember,
    documents: (documentResult.data ?? []) as StaffDocument[],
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
 * who still work here. Used by the dashboard notice; reads only documents
 * whose expiry date is near, so it stays cheap.
 */
export async function getStaffDocumentAlerts(
  restaurant: Partial<RestaurantLocalization> & { id: string }
): Promise<DocumentAlert[]> {
  const admin = requireAdmin();
  const today = staffToday(restaurant);
  const [y, m, d] = today.split("-").map(Number);
  const horizon = new Date(Date.UTC(y, m - 1, d + DOCUMENT_EXPIRY_WARNING_DAYS))
    .toISOString()
    .slice(0, 10);
  const documentResult = await admin
    .from("staff_documents")
    .select(DOCUMENT_COLUMNS)
    .eq("restaurant_id", restaurant.id)
    .not("expires_on", "is", null)
    .lte("expires_on", horizon)
    .limit(200);
  if (documentResult.error) throw new Error("Staff documents could not be loaded.");
  const documents = (documentResult.data ?? []) as StaffDocument[];
  if (documents.length === 0) return [];

  const staffIds = [...new Set(documents.map((doc) => doc.staff_id))];
  const staffResult = await admin
    .from("staff_members")
    .select("id,full_name,status")
    .eq("restaurant_id", restaurant.id)
    .in("id", staffIds);
  if (staffResult.error) throw new Error("Staff records could not be loaded.");
  return documentAlerts(
    (staffResult.data ?? []) as Pick<StaffMember, "id" | "full_name" | "status">[],
    documents,
    today
  );
}

import "server-only";

import { createHash, randomBytes } from "node:crypto";
import type { StaffDocument, StaffMember } from "@/lib/staff";
import type { StaffDocumentSubmission } from "@/lib/staff-document-submissions";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { RestaurantLocalization } from "@/lib/types";

// Private staff link (/staff/<token>), opened from WhatsApp by staff who have
// no dashboard login.
//
// * The link's secret is stored only as a SHA-256 hash.
// * The link locks to the first phone that taps "Activate": that browser gets
//   a random device secret in an httpOnly cookie and only its hash is stored.
//   Binding needs a deliberate tap (a server action), never a page view, so
//   WhatsApp's link-preview fetch cannot claim the link.
// * Every read is scoped by the link row's own restaurant_id and staff_id,
//   never by anything the browser sends. Staff who have left lose access.

export const STAFF_TOKEN_PATTERN = /^[A-Za-z0-9_-]{30,64}$/;
export const STAFF_DEVICE_COOKIE = "wo_staff_device";
const DEVICE_PATTERN = /^[A-Za-z0-9_-]{40,64}$/;
/** Don't rewrite last_seen_at more often than this. */
const LAST_SEEN_GAP_MS = 10 * 60 * 1000;

function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function publicAppUrl() {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (configured) return configured;
  const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
  return vercelUrl ? `https://${vercelUrl}` : "http://localhost:3000";
}

/** A fresh staff link; store only `hash`. */
export function newStaffPortalToken() {
  const token = randomBytes(24).toString("base64url");
  return { token, hash: sha256(token), url: `${publicAppUrl()}/staff/${token}` };
}

/** A fresh device secret for the cookie; store only its hash. */
export function newStaffDeviceSecret() {
  const secret = randomBytes(32).toString("base64url");
  return { secret, hash: sha256(secret) };
}

export function hashStaffDeviceSecret(secret: string | null | undefined): string | null {
  return secret && DEVICE_PATTERN.test(secret) ? sha256(secret) : null;
}

export type StaffPortalAccess = "unbound" | "this_device" | "other_device";

export type StaffPortalView = {
  access: StaffPortalAccess;
  restaurant: Partial<RestaurantLocalization> & { id: string; name: string };
  staff: Pick<StaffMember, "id" | "full_name" | "job_title" | "joining_date" | "employment_type" | "status" | "rider_id" | "document_profile">;
  documents: Pick<StaffDocument, "id" | "staff_id" | "document_type" | "document_label" | "expires_on">[];
  /** Their recent uploads and what the owner decided. */
  submissions: Pick<
    StaffDocumentSubmission,
    "id" | "document_type" | "document_label" | "status" | "review_note" | "created_at"
  >[];
};

type LinkRow = {
  staff_id: string;
  restaurant_id: string;
  device_hash: string | null;
  last_seen_at: string | null;
};

async function findLink(token: string) {
  if (!STAFF_TOKEN_PATTERN.test(token)) return null;
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("unavailable");
  const { data, error } = await admin
    .from("enabled_staff_links")
    .select("staff_id,restaurant_id,device_hash,last_seen_at")
    .eq("token_hash", sha256(token))
    .maybeSingle();
  if (error) throw new Error("lookup failed");
  return (data as LinkRow | null) ?? null;
}

/**
 * Everything the staff page shows, or null when the link is unknown, revoked
 * or belongs to someone who has left. Personal details are only returned to
 * the phone the link is locked to.
 */
export async function getStaffPortalView(
  token: string,
  deviceSecret: string | null | undefined
): Promise<StaffPortalView | null> {
  const link = await findLink(token);
  if (!link) return null;
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("unavailable");

  const [staffResult, restaurantResult] = await Promise.all([
    admin
      .from("staff_members")
      .select("id,full_name,job_title,joining_date,employment_type,status,rider_id,document_profile")
      .eq("id", link.staff_id)
      .eq("restaurant_id", link.restaurant_id)
      .maybeSingle(),
    admin
      .from("restaurants")
      .select("id,name,country_code,currency_code,locale,phone_country_code,time_zone")
      .eq("id", link.restaurant_id)
      .maybeSingle()
  ]);
  if (staffResult.error || restaurantResult.error) throw new Error("lookup failed");
  const staff = staffResult.data as StaffPortalView["staff"] | null;
  const restaurant = restaurantResult.data as StaffPortalView["restaurant"] | null;
  if (!staff || !restaurant || staff.status === "left") return null;

  const deviceHash = hashStaffDeviceSecret(deviceSecret);
  const access: StaffPortalAccess = !link.device_hash
    ? "unbound"
    : deviceHash === link.device_hash
      ? "this_device"
      : "other_device";

  if (access !== "this_device") {
    // Only the first name is shown before the phone is confirmed.
    return {
      access,
      restaurant: { id: restaurant.id, name: restaurant.name },
      staff: { ...staff, full_name: staff.full_name.trim().split(/\s+/)[0] ?? "", job_title: null },
      documents: [],
      submissions: []
    };
  }

  const [documentResult, submissionResult] = await Promise.all([
    admin
      .from("staff_documents")
      .select("id,staff_id,document_type,document_label,expires_on")
      .eq("restaurant_id", link.restaurant_id)
      .eq("staff_id", link.staff_id)
      .order("expires_on", { ascending: true, nullsFirst: false }),
    admin
      .from("staff_document_submissions")
      .select("id,document_type,document_label,status,review_note,created_at")
      .eq("restaurant_id", link.restaurant_id)
      .eq("staff_id", link.staff_id)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(10),
    !link.last_seen_at || Date.now() - Date.parse(link.last_seen_at) > LAST_SEEN_GAP_MS
      ? admin
          .from("staff_portal_links")
          .update({ last_seen_at: new Date().toISOString() })
          .eq("staff_id", link.staff_id)
          .eq("restaurant_id", link.restaurant_id)
      : Promise.resolve(null)
  ]);
  if (documentResult.error || submissionResult.error) throw new Error("lookup failed");

  return {
    access,
    restaurant,
    staff,
    documents: (documentResult.data ?? []) as StaffPortalView["documents"],
    submissions: (submissionResult.data ?? []) as StaffPortalView["submissions"]
  };
}

export type BindResult = "bound" | "already_this_device" | "other_device" | "not_found";

/**
 * Lock the link to this browser. `deviceHash` is the hash of the cookie the
 * caller will set. Only succeeds while the link is unbound (atomic).
 */
export async function bindStaffPortalDevice(token: string, deviceHash: string): Promise<BindResult> {
  const link = await findLink(token);
  if (!link) return "not_found";
  if (link.device_hash) {
    return link.device_hash === deviceHash ? "already_this_device" : "other_device";
  }
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("unavailable");

  const staffResult = await admin
    .from("staff_members")
    .select("status")
    .eq("id", link.staff_id)
    .eq("restaurant_id", link.restaurant_id)
    .maybeSingle();
  if (staffResult.error) throw new Error("lookup failed");
  if (!staffResult.data || staffResult.data.status === "left") return "not_found";

  const now = new Date().toISOString();
  const { data, error } = await admin
    .from("staff_portal_links")
    .update({ device_hash: deviceHash, device_bound_at: now, last_seen_at: now })
    .eq("token_hash", sha256(token))
    .is("device_hash", null)
    .select("staff_id");
  if (error) throw new Error("bind failed");
  return data && data.length > 0 ? "bound" : "other_device";
}

/**
 * The staff member behind a link, only when this browser is the phone the
 * link is locked to and they still work here. Used by every staff-side write
 * (clock in/out), so a forwarded link can never punch for someone.
 */
export async function resolveStaffForDevice(
  token: string,
  deviceSecret: string | null | undefined
): Promise<{ restaurantId: string; staffId: string; fullName: string } | null> {
  const deviceHash = hashStaffDeviceSecret(deviceSecret);
  if (!deviceHash) return null;
  const link = await findLink(token);
  if (!link || !link.device_hash || link.device_hash !== deviceHash) return null;
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("unavailable");
  const { data, error } = await admin
    .from("staff_members")
    .select("id,full_name,status")
    .eq("id", link.staff_id)
    .eq("restaurant_id", link.restaurant_id)
    .maybeSingle();
  if (error) throw new Error("lookup failed");
  if (!data || data.status === "left") return null;
  return { restaurantId: link.restaurant_id, staffId: link.staff_id, fullName: data.full_name as string };
}

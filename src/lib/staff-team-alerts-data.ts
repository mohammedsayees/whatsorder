import "server-only";

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendStaffPush } from "@/lib/staff-push";
import { STAFF_MANAGEMENT_ROLES } from "@/lib/staff";
import {
  STAFF_ALERT_KINDS,
  roleSeesAudience,
  staffAlertPushes,
  strongestTeamRole,
  teamAlertPushBody,
  type StaffAlertAudience,
  type StaffAlertKind,
  type StaffAlertWhatsAppStatus
} from "@/lib/staff-team-alerts";
import { getSupabaseAdmin } from "@/lib/supabase";

// Team alerts on the staff page: who receives them, saving them, phone
// notifications, and the list on the receiver's staff page. Every query is
// scoped by restaurant_id. Receivers are staff profiles linked to a dashboard
// login whose live membership role is owner, manager or restaurant_admin.

export type TeamAlertReceiver = { staffId: string; userId: string; role: string };

export type TeamAlert = {
  id: string;
  kind: StaffAlertKind;
  audience: StaffAlertAudience;
  subject_staff_id: string | null;
  title: string;
  body: string;
  whatsapp_status: StaffAlertWhatsAppStatus;
  created_at: string;
};

export type TeamAlertsView = {
  role: string;
  alerts: TeamAlert[];
  unread: number;
};

const FEED_DAYS = 7;
const FEED_LIMIT = 40;

/** Stored form of a dedupe key (fixed length, no ids in the clear). */
export function staffAlertDedupeHash(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/** Linked owners/managers of this restaurant, with their live dashboard role. */
export async function getTeamAlertReceivers(admin: SupabaseClient, restaurantId: string): Promise<TeamAlertReceiver[]> {
  const { data: staff, error } = await admin
    .from("staff_members")
    .select("id,user_id")
    .eq("restaurant_id", restaurantId)
    .not("user_id", "is", null)
    .neq("status", "left")
    .limit(50);
  if (error) throw new Error("Alert receivers could not be loaded.");
  const linked = ((staff ?? []) as Array<{ id: string; user_id: string }>).filter((row) => row.user_id);
  if (linked.length === 0) return [];

  const { data: memberships, error: membershipError } = await admin
    .from("restaurant_users")
    .select("user_id,role")
    .eq("restaurant_id", restaurantId)
    .in(
      "user_id",
      linked.map((row) => row.user_id)
    )
    .not("accepted_at", "is", null)
    .in("role", [...STAFF_MANAGEMENT_ROLES]);
  if (membershipError) throw new Error("Alert receivers could not be loaded.");
  const rolesByUser = new Map<string, string[]>();
  for (const row of (memberships ?? []) as Array<{ user_id: string; role: string }>) {
    rolesByUser.set(row.user_id, [...(rolesByUser.get(row.user_id) ?? []), row.role]);
  }

  const receivers: TeamAlertReceiver[] = [];
  for (const row of linked) {
    const role = strongestTeamRole(rolesByUser.get(row.user_id) ?? []);
    if (role) receivers.push({ staffId: row.id, userId: row.user_id, role });
  }
  return receivers;
}

/** Whether anyone would see an alert for this audience on their staff page. Never throws. */
export async function hasTeamAlertReceivers(restaurantId: string, audience: StaffAlertAudience = "managers"): Promise<boolean> {
  const admin = getSupabaseAdmin();
  if (!admin) return false;
  try {
    const receivers = await getTeamAlertReceivers(admin, restaurantId);
    return receivers.some((receiver) => roleSeesAudience(receiver.role, audience));
  } catch {
    return false;
  }
}

/**
 * Save the alert. With a dedupe key, a repeat (a cron retrying WhatsApp)
 * returns the existing row with isNew false, so it is neither saved nor
 * pushed twice.
 */
export async function recordStaffAlert(
  admin: SupabaseClient,
  input: {
    restaurantId: string;
    kind: StaffAlertKind;
    audience: StaffAlertAudience;
    subjectStaffId: string | null;
    title: string;
    body: string;
    dedupeKey?: string | null;
    whatsappStatus: StaffAlertWhatsAppStatus;
  }
): Promise<{ id: string; isNew: boolean } | null> {
  if (!(STAFF_ALERT_KINDS as ReadonlyArray<string>).includes(input.kind)) return null;
  const dedupe = input.dedupeKey ? staffAlertDedupeHash(input.dedupeKey) : null;
  const row = {
    restaurant_id: input.restaurantId,
    kind: input.kind,
    audience: input.audience,
    subject_staff_id: input.subjectStaffId,
    title: input.title.trim().slice(0, 160) || "Staff alert",
    body: input.body.trim().slice(0, 4000) || input.title.trim().slice(0, 160) || "Staff alert",
    whatsapp_status: input.whatsappStatus,
    dedupe_key: dedupe
  };
  if (!dedupe) {
    const { data, error } = await admin.from("staff_alerts").insert(row).select("id").single();
    if (error || !data) return null;
    return { id: data.id as string, isNew: true };
  }
  const { data, error } = await admin
    .from("staff_alerts")
    .upsert(row, { onConflict: "restaurant_id,dedupe_key", ignoreDuplicates: true })
    .select("id");
  if (error) return null;
  const inserted = (data?.[0] as { id: string } | undefined)?.id;
  if (inserted) return { id: inserted, isNew: true };
  const { data: existing } = await admin
    .from("staff_alerts")
    .select("id")
    .eq("restaurant_id", input.restaurantId)
    .eq("dedupe_key", dedupe)
    .maybeSingle();
  return existing ? { id: existing.id as string, isNew: false } : null;
}

/** Record what WhatsApp and the phone notifications did. */
export async function finishStaffAlert(
  admin: SupabaseClient,
  input: { restaurantId: string; alertId: string; whatsappStatus: StaffAlertWhatsAppStatus; pushCount?: number }
): Promise<void> {
  const update: Record<string, unknown> = { whatsapp_status: input.whatsappStatus, updated_at: new Date().toISOString() };
  if (input.pushCount !== undefined) update.push_count = input.pushCount;
  await admin.from("staff_alerts").update(update).eq("id", input.alertId).eq("restaurant_id", input.restaurantId);
}

/**
 * Ring the phones of receivers who may see this alert, except the person it
 * is about. Returns how many pushes were accepted.
 */
export async function pushTeamAlert(
  admin: SupabaseClient,
  input: {
    restaurantId: string;
    restaurantName: string;
    alertId: string;
    kind: StaffAlertKind;
    audience: StaffAlertAudience;
    subjectStaffId: string | null;
    title: string;
    receivers: TeamAlertReceiver[];
  }
): Promise<number> {
  if (!staffAlertPushes(input.kind)) return 0;
  const targets = input.receivers.filter(
    (receiver) => receiver.staffId !== input.subjectStaffId && roleSeesAudience(receiver.role, input.audience)
  );
  const counts = await Promise.all(
    targets.map((receiver) =>
      sendStaffPush({
        admin,
        restaurantId: input.restaurantId,
        staffId: receiver.staffId,
        payload: {
          title: input.title.slice(0, 120),
          body: teamAlertPushBody(input.restaurantName),
          tag: `team-${input.alertId}`
        },
        ttlSeconds: 6 * 60 * 60
      })
    )
  );
  return counts.reduce((sum, count) => sum + count, 0);
}

/** Live dashboard role of a staff profile's linked login, or null when it gets no team alerts. */
export async function getTeamRoleForStaff(restaurantId: string, staffId: string): Promise<string | null> {
  const admin = getSupabaseAdmin();
  if (!admin) return null;
  const { data: member, error } = await admin
    .from("staff_members")
    .select("user_id,status")
    .eq("restaurant_id", restaurantId)
    .eq("id", staffId)
    .maybeSingle();
  if (error) throw new Error("Team role could not be loaded.");
  const userId = (member as { user_id?: string | null; status?: string } | null)?.user_id;
  if (!member || !userId || member.status === "left") return null;
  const { data: memberships, error: membershipError } = await admin
    .from("restaurant_users")
    .select("role")
    .eq("restaurant_id", restaurantId)
    .eq("user_id", userId)
    .not("accepted_at", "is", null)
    .in("role", [...STAFF_MANAGEMENT_ROLES]);
  if (membershipError) throw new Error("Team role could not be loaded.");
  return strongestTeamRole(((memberships ?? []) as Array<{ role: string }>).map((row) => row.role));
}

/** The receiver's alerts for the last week, or null when this person gets none. */
export async function getTeamAlertsView(restaurantId: string, staffId: string, now = new Date()): Promise<TeamAlertsView | null> {
  const role = await getTeamRoleForStaff(restaurantId, staffId);
  if (!role) return null;
  const admin = getSupabaseAdmin();
  if (!admin) return null;
  const since = new Date(now.getTime() - FEED_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const audiences: StaffAlertAudience[] = roleSeesAudience(role, "owners") ? ["managers", "owners"] : ["managers"];
  const [alertsResult, readResult] = await Promise.all([
    admin
      .from("staff_alerts")
      .select("id,kind,audience,subject_staff_id,title,body,whatsapp_status,created_at")
      .eq("restaurant_id", restaurantId)
      .in("audience", audiences)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(FEED_LIMIT + 10),
    admin
      .from("staff_alert_reads")
      .select("last_seen_at")
      .eq("restaurant_id", restaurantId)
      .eq("staff_id", staffId)
      .maybeSingle()
  ]);
  if (alertsResult.error) throw new Error("Team alerts could not be loaded.");
  const alerts = ((alertsResult.data ?? []) as TeamAlert[])
    .filter((alert) => alert.subject_staff_id !== staffId)
    .slice(0, FEED_LIMIT);
  const lastSeen = (readResult.data as { last_seen_at?: string } | null)?.last_seen_at ?? null;
  const unread = alerts.filter((alert) => !lastSeen || alert.created_at > lastSeen).length;
  return { role, alerts, unread };
}

/** Mark every alert up to now as read for this receiver. */
export async function markTeamAlertsSeen(restaurantId: string, staffId: string): Promise<boolean> {
  const admin = getSupabaseAdmin();
  if (!admin) return false;
  const { error } = await admin
    .from("staff_alert_reads")
    .upsert(
      { restaurant_id: restaurantId, staff_id: staffId, last_seen_at: new Date().toISOString() },
      { onConflict: "restaurant_id,staff_id" }
    );
  return !error;
}

export type TeamLoginOption = { userId: string; label: string; role: string };

/** Dashboard logins of this restaurant that can get team alerts (owners, managers). */
export async function getTeamLoginOptions(restaurantId: string): Promise<TeamLoginOption[]> {
  const admin = getSupabaseAdmin();
  if (!admin) return [];
  const { data, error } = await admin
    .from("restaurant_users")
    .select("user_id,email,phone_e164,role")
    .eq("restaurant_id", restaurantId)
    .not("accepted_at", "is", null)
    .not("user_id", "is", null)
    .in("role", [...STAFF_MANAGEMENT_ROLES])
    .order("email");
  if (error) throw new Error("Dashboard logins could not be loaded.");
  const byUser = new Map<string, { label: string; roles: string[] }>();
  for (const row of (data ?? []) as Array<{ user_id: string; email: string | null; phone_e164: string | null; role: string }>) {
    const current = byUser.get(row.user_id);
    const label = row.email || row.phone_e164 || "Dashboard login";
    byUser.set(row.user_id, { label: current?.label ?? label, roles: [...(current?.roles ?? []), row.role] });
  }
  return [...byUser.entries()]
    .map(([userId, entry]) => ({ userId, label: entry.label, role: strongestTeamRole(entry.roles) ?? "manager" }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** Whether this login is an accepted owner/manager of the restaurant. */
export async function isTeamLogin(restaurantId: string, userId: string): Promise<boolean> {
  const options = await getTeamLoginOptions(restaurantId);
  return options.some((option) => option.userId === userId);
}

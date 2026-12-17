import "server-only";

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdvanceRoom } from "@/lib/staff-advances-data";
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

/**
 * Team alerts are short-lived notices: the feed shows the last 48 hours and
 * the daily staff job deletes older ones. The real records (attendance,
 * breaks, checklists, leave, advances, feedback) live in their own tables,
 * and every alert also went out on WhatsApp. Every dedupe key in use is
 * scoped to a day or a shift, so deleting after 48 hours never re-sends one.
 */
export const TEAM_ALERT_RETENTION_HOURS = 48;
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

/** The linked dashboard login and its live role, or null when this staff profile gets no team alerts. */
export async function getTeamIdentityForStaff(
  restaurantId: string,
  staffId: string
): Promise<{ userId: string; role: string } | null> {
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
  const role = strongestTeamRole(((memberships ?? []) as Array<{ role: string }>).map((row) => row.role));
  return role ? { userId, role } : null;
}

/** Live dashboard role of a staff profile's linked login, or null when it gets no team alerts. */
export async function getTeamRoleForStaff(restaurantId: string, staffId: string): Promise<string | null> {
  return (await getTeamIdentityForStaff(restaurantId, staffId))?.role ?? null;
}

/** The receiver's alerts for the last week, or null when this person gets none. */
export async function getTeamAlertsView(restaurantId: string, staffId: string, now = new Date()): Promise<TeamAlertsView | null> {
  const role = await getTeamRoleForStaff(restaurantId, staffId);
  if (!role) return null;
  const admin = getSupabaseAdmin();
  if (!admin) return null;
  const since = new Date(now.getTime() - TEAM_ALERT_RETENTION_HOURS * 60 * 60 * 1000).toISOString();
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

export type PendingLeave = {
  id: string;
  staffId: string;
  staffName: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  days: number;
  reason: string | null;
};

export type PendingClock = {
  id: string;
  staffId: string;
  staffName: string;
  intent: "in" | "out";
  requestedAt: string;
  locationStatus: string;
  distanceM: number | null;
  note: string | null;
};

/**
 * Leave and clock requests waiting for a decision, for a linked owner or
 * manager's staff page. Never their own requests: someone else decides those.
 */
export async function getPendingTeamRequests(
  restaurantId: string,
  viewerStaffId: string
): Promise<{ leave: PendingLeave[]; clock: PendingClock[] }> {
  const admin = getSupabaseAdmin();
  if (!admin) return { leave: [], clock: [] };
  const [leaveResult, clockResult] = await Promise.all([
    admin
      .from("staff_leave_requests")
      .select("id,staff_id,leave_type,start_date,end_date,days,reason")
      .eq("restaurant_id", restaurantId)
      .eq("status", "pending")
      .neq("staff_id", viewerStaffId)
      .order("start_date", { ascending: true })
      .limit(30),
    admin
      .from("staff_clock_requests")
      .select("id,staff_id,intent,requested_at,location_status,distance_m,note")
      .eq("restaurant_id", restaurantId)
      .eq("status", "pending")
      .neq("staff_id", viewerStaffId)
      .order("requested_at", { ascending: true })
      .limit(30)
  ]);
  if (leaveResult.error || clockResult.error) throw new Error("Waiting requests could not be loaded.");
  type LeaveRow = { id: string; staff_id: string; leave_type: string; start_date: string; end_date: string; days: number | string; reason: string | null };
  type ClockRow = { id: string; staff_id: string; intent: "in" | "out"; requested_at: string; location_status: string; distance_m: number | null; note: string | null };
  const leaveRows = (leaveResult.data ?? []) as LeaveRow[];
  const clockRows = (clockResult.data ?? []) as ClockRow[];
  const staffIds = [...new Set([...leaveRows, ...clockRows].map((row) => row.staff_id))];
  const names = new Map<string, string>();
  if (staffIds.length > 0) {
    const { data, error } = await admin
      .from("staff_members")
      .select("id,full_name")
      .eq("restaurant_id", restaurantId)
      .in("id", staffIds);
    if (error) throw new Error("Waiting requests could not be loaded.");
    for (const row of (data ?? []) as Array<{ id: string; full_name: string }>) names.set(row.id, row.full_name);
  }
  return {
    leave: leaveRows.map((row) => ({
      id: row.id,
      staffId: row.staff_id,
      staffName: names.get(row.staff_id) ?? "A staff member",
      leaveType: row.leave_type,
      startDate: row.start_date,
      endDate: row.end_date,
      days: Number(row.days),
      reason: row.reason
    })),
    clock: clockRows.map((row) => ({
      id: row.id,
      staffId: row.staff_id,
      staffName: names.get(row.staff_id) ?? "A staff member",
      intent: row.intent,
      requestedAt: row.requested_at,
      locationStatus: row.location_status,
      distanceM: row.distance_m,
      note: row.note
    }))
  };
}

export type PendingAdvance = {
  id: string;
  staffId: string;
  staffName: string;
  requestedFils: number;
  reason: string | null;
  createdAt: string;
  /** What the owner's limit still allows for this person (null: unknown). */
  availableFils: number | null;
  salaryKnown: boolean;
};

/** Salary advance requests waiting for an owner (never the viewer's own). Owners only: the caller checks. */
export async function getPendingAdvancesForOwner(restaurantId: string, viewerStaffId: string): Promise<PendingAdvance[]> {
  const admin = getSupabaseAdmin();
  if (!admin) return [];
  const { data, error } = await admin
    .from("staff_salary_advances")
    .select("id,staff_id,requested_fils,reason,created_at")
    .eq("restaurant_id", restaurantId)
    .eq("status", "requested")
    .neq("staff_id", viewerStaffId)
    .order("created_at", { ascending: true })
    .limit(20);
  if (error) throw new Error("Advance requests could not be loaded.");
  const rows = (data ?? []) as Array<{ id: string; staff_id: string; requested_fils: number; reason: string | null; created_at: string }>;
  if (rows.length === 0) return [];
  const staffIds = [...new Set(rows.map((row) => row.staff_id))];
  const [{ data: members, error: memberError }, rooms] = await Promise.all([
    admin.from("staff_members").select("id,full_name").eq("restaurant_id", restaurantId).in("id", staffIds),
    Promise.all(staffIds.map(async (id) => [id, await getAdvanceRoom(restaurantId, id).catch(() => null)] as const))
  ]);
  if (memberError) throw new Error("Advance requests could not be loaded.");
  const names = new Map(((members ?? []) as Array<{ id: string; full_name: string }>).map((row) => [row.id, row.full_name]));
  const roomBy = new Map(rooms);
  return rows.map((row) => {
    const room = roomBy.get(row.staff_id) ?? null;
    return {
      id: row.id,
      staffId: row.staff_id,
      staffName: names.get(row.staff_id) ?? "A staff member",
      requestedFils: Number(row.requested_fils),
      reason: row.reason,
      createdAt: row.created_at,
      availableFils: room && room.salaryKnown ? room.availableFils : null,
      salaryKnown: Boolean(room?.salaryKnown)
    };
  });
}

export type TeamFeedbackItem = {
  id: string;
  category: string;
  message: string;
  anonymous: boolean;
  ownerOnly: boolean;
  status: string;
  reply: string | null;
  createdAt: string;
  /** Named sender's name; null when anonymous. */
  senderName: string | null;
};

/**
 * Open staff messages (received / looking into it) for a linked owner or
 * manager's staff page, the same ones the dashboard shows them: owner-only
 * messages for owners only. Never the viewer's own named messages.
 */
export async function getOpenTeamFeedback(
  restaurantId: string,
  viewerStaffId: string,
  includeOwnerOnly: boolean
): Promise<TeamFeedbackItem[]> {
  const admin = getSupabaseAdmin();
  if (!admin) return [];
  let query = admin
    .from("staff_feedback")
    .select("id,staff_id,anonymous,category,message,owner_only,status,reply,created_at")
    .eq("restaurant_id", restaurantId)
    .in("status", ["new", "looking"]);
  if (!includeOwnerOnly) query = query.eq("owner_only", false);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(15);
  if (error) throw new Error("Staff messages could not be loaded.");
  type Row = {
    id: string;
    staff_id: string | null;
    anonymous: boolean;
    category: string;
    message: string;
    owner_only: boolean;
    status: string;
    reply: string | null;
    created_at: string;
  };
  const rows = ((data ?? []) as Row[]).filter((row) => row.anonymous || row.staff_id !== viewerStaffId);
  const named = [...new Set(rows.filter((row) => !row.anonymous && row.staff_id).map((row) => row.staff_id as string))];
  const names = new Map<string, string>();
  if (named.length > 0) {
    const { data: members } = await admin.from("staff_members").select("id,full_name").eq("restaurant_id", restaurantId).in("id", named);
    for (const row of (members ?? []) as Array<{ id: string; full_name: string }>) names.set(row.id, row.full_name);
  }
  return rows.slice(0, 10).map((row) => ({
    id: row.id,
    category: row.category,
    message: row.message,
    anonymous: row.anonymous,
    ownerOnly: row.owner_only,
    status: row.status,
    reply: row.reply,
    createdAt: row.created_at,
    senderName: row.anonymous || !row.staff_id ? null : (names.get(row.staff_id) ?? "A staff member")
  }));
}

/**
 * Daily retention job: delete team alerts older than 48 hours, for every
 * restaurant. Deletes by age only and reads nothing back. Returns how many
 * were deleted.
 */
export async function deleteOldStaffAlerts(now = new Date()): Promise<number> {
  const admin = getSupabaseAdmin();
  if (!admin) return 0;
  const cutoff = new Date(now.getTime() - TEAM_ALERT_RETENTION_HOURS * 60 * 60 * 1000).toISOString();
  const { count, error } = await admin.from("staff_alerts").delete({ count: "exact" }).lt("created_at", cutoff);
  if (error) throw new Error("Old team alerts could not be deleted.");
  return count ?? 0;
}

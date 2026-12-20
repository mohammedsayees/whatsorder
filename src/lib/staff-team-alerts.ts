// Team alerts on the staff page (staff/admin path). Pure helpers shared by
// the alert sender, the staff page and tests. Keep this file free of
// server-only imports.
//
// Owners and managers whose staff profile is linked to their dashboard login
// get every staff alert on their own staff page, as well as on WhatsApp.

import { STAFF_MANAGEMENT_ROLES, STAFF_SALARY_ROLES } from "@/lib/staff";

export const STAFF_ALERT_KINDS = [
  "late",
  "no_show",
  "punch",
  "clock_request",
  "break",
  "break_overrun",
  "rider_trip",
  "leave_request",
  "advance_request",
  "feedback",
  "feedback_digest",
  "checklist_missed",
  "checklist_overdue",
  "checklist_uncovered",
  "checklist_covered",
  "leave_decided",
  "clock_request_decided",
  "advance_decided",
  "document_submitted"
] as const;
export type StaffAlertKind = (typeof STAFF_ALERT_KINDS)[number];

/** managers: owners and managers. owners: salary matters, owners only. */
export const STAFF_ALERT_AUDIENCES = ["managers", "owners"] as const;
export type StaffAlertAudience = (typeof STAFF_ALERT_AUDIENCES)[number];

export const STAFF_ALERT_WHATSAPP_STATUSES = ["pending", "sent", "partial", "failed", "not_configured"] as const;
export type StaffAlertWhatsAppStatus = (typeof STAFF_ALERT_WHATSAPP_STATUSES)[number];

/**
 * Kinds that also ring the receiver's phone. The rest (routine punches,
 * breaks, rider trips, checklist hand-overs) only appear in the list, so the
 * phone isn't buzzing all day.
 */
const PUSH_KINDS: ReadonlySet<StaffAlertKind> = new Set<StaffAlertKind>([
  "late",
  "no_show",
  "clock_request",
  "break_overrun",
  "leave_request",
  "advance_request",
  "feedback",
  "feedback_digest",
  "checklist_missed",
  "checklist_overdue",
  "checklist_uncovered",
  "document_submitted"
]);

export function staffAlertPushes(kind: StaffAlertKind): boolean {
  return PUSH_KINDS.has(kind);
}

export const STAFF_ALERT_KIND_LABELS: Record<StaffAlertKind, string> = {
  late: "Late",
  no_show: "No-show",
  punch: "Clock in/out",
  clock_request: "Clock request",
  break: "Break",
  break_overrun: "Break over time",
  rider_trip: "Delivery",
  leave_request: "Leave",
  advance_request: "Advance",
  feedback: "Feedback",
  feedback_digest: "Feedback",
  checklist_missed: "Checklist",
  checklist_overdue: "Checklist",
  checklist_uncovered: "Checklist",
  checklist_covered: "Checklist",
  leave_decided: "Leave decided",
  clock_request_decided: "Clock request decided",
  advance_decided: "Advance decided",
  document_submitted: "Document"
};

/** Dashboard page where the alert can be acted on. */
export const STAFF_ALERT_ADMIN_PATHS: Record<StaffAlertKind, string> = {
  late: "/admin/staff/attendance",
  no_show: "/admin/staff/attendance",
  punch: "/admin/staff/attendance",
  clock_request: "/admin/staff/attendance",
  break: "/admin/staff/attendance",
  break_overrun: "/admin/staff/attendance",
  rider_trip: "/admin/staff/attendance",
  leave_request: "/admin/staff/leave",
  advance_request: "/admin/staff/advances",
  feedback: "/admin/staff/feedback",
  feedback_digest: "/admin/staff/feedback",
  checklist_missed: "/admin/staff/checklists",
  checklist_overdue: "/admin/staff/checklists",
  checklist_uncovered: "/admin/staff/checklists",
  checklist_covered: "/admin/staff/checklists",
  leave_decided: "/admin/staff/leave",
  clock_request_decided: "/admin/staff/attendance",
  advance_decided: "/admin/staff/advances",
  document_submitted: "/admin/staff/documents"
};

/** Kinds that record a decision made in the app: no WhatsApp went out for them. */
const DECISION_KINDS: ReadonlySet<StaffAlertKind> = new Set<StaffAlertKind>([
  "leave_decided",
  "clock_request_decided",
  "advance_decided"
]);

export function isDecisionAlert(kind: StaffAlertKind): boolean {
  return DECISION_KINDS.has(kind);
}

/** Dashboard roles that get team alerts on their staff page. */
export function isTeamAlertRole(role: string | null | undefined): boolean {
  return Boolean(role && (STAFF_MANAGEMENT_ROLES as ReadonlyArray<string>).includes(role));
}

/** Whether a receiver with this dashboard role may see this audience. */
export function roleSeesAudience(role: string | null | undefined, audience: StaffAlertAudience): boolean {
  if (!isTeamAlertRole(role)) return false;
  return audience === "managers" || (STAFF_SALARY_ROLES as ReadonlyArray<string>).includes(role as string);
}

const ROLE_RANK: Record<string, number> = { manager: 1, owner: 2, restaurant_admin: 3 };

/** The strongest of several membership roles (one login can hold more than one row). */
export function strongestTeamRole(roles: ReadonlyArray<string>): string | null {
  let best: string | null = null;
  for (const role of roles) {
    if (!isTeamAlertRole(role)) continue;
    if (!best || (ROLE_RANK[role] ?? 0) > (ROLE_RANK[best] ?? 0)) best = role;
  }
  return best;
}

/** What WhatsApp did, from the sender's counts. */
export function whatsappStatusFor(result: { sent: number; failed: number }): StaffAlertWhatsAppStatus {
  if (result.sent === 0 && result.failed === 0) return "not_configured";
  if (result.failed === 0) return "sent";
  return result.sent > 0 ? "partial" : "failed";
}

export const WHATSAPP_STATUS_NOTES: Record<StaffAlertWhatsAppStatus, string> = {
  pending: "Sending on WhatsApp…",
  sent: "Also sent on WhatsApp",
  partial: "WhatsApp reached only some numbers",
  failed: "WhatsApp failed",
  not_configured: "No WhatsApp alert set up"
};

/**
 * A cron check should release its claim and try again later only when
 * nobody got the alert: WhatsApp had targets and all failed, or nothing was
 * saved for the staff page either. A retried alert is not saved twice (the
 * check passes a dedupe key).
 */
export function staffAlertNeedsRetry(result: { sent: number; failed: number; recorded: boolean }): boolean {
  if (result.sent > 0) return false;
  return result.failed > 0 || !result.recorded;
}

/** Single line for the lock screen: names and kinds only, never amounts, reasons or message text. */
export function teamAlertPushBody(restaurantName: string): string {
  return `${restaurantName} · Tap to open your staff page.`;
}

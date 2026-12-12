// Breaks and errands inside a shift (staff/admin path). Pure helpers: the
// owner's settings, how long a break may last, and the WhatsApp group posts.
//
// A break never ends the attendance session: breaks are paid for now, so
// worked time stays clock-in to clock-out. Break records exist for
// transparency (who is away, since when, for how long).

export const BREAK_KINDS = ["break", "errand", "delivery"] as const;
export type BreakKind = (typeof BREAK_KINDS)[number];

export const BREAK_KIND_LABELS: Record<BreakKind, string> = {
  break: "Break",
  errand: "Errand",
  delivery: "Delivery"
};

export const BREAK_ALERT_MODES = ["all", "overrun", "off"] as const;
export type BreakAlertsMode = (typeof BREAK_ALERT_MODES)[number];

export const BREAK_ALERT_MODE_LABELS: Record<BreakAlertsMode, string> = {
  all: "Every break, errand and delivery (out and back), plus over-time alerts",
  overrun: "Only when someone is away longer than allowed",
  off: "Nothing"
};

/** Over-time alerts go out once a break is this many minutes past its allowance. */
export const BREAK_OVERRUN_GRACE_MINUTES = 5;
export const BREAK_REASON_MAX = 120;

/** Quick picks for "Out on errand"; the person can also type their own. */
export const ERRAND_REASONS = ["Buying supplies", "Bank / cash deposit", "Delivery outside the app"] as const;

export type BreakSettings = {
  alertsMode: BreakAlertsMode;
  /** Minutes a break may last when the roster gives no break length. */
  breakAllowanceMinutes: number;
  errandAllowanceMinutes: number;
  deliveryAllowanceMinutes: number;
  /** Post "out with order" / "delivered" for clocked-in staff who are riders. */
  riderTripAlertsEnabled: boolean;
};

export const DEFAULT_BREAK_SETTINGS: BreakSettings = {
  alertsMode: "all",
  breakAllowanceMinutes: 15,
  errandAllowanceMinutes: 45,
  deliveryAllowanceMinutes: 30,
  riderTripAlertsEnabled: true
};

export type StaffBreak = {
  id: string;
  staff_id: string;
  session_id: string;
  kind: BreakKind;
  reason: string | null;
  allowance_minutes: number;
  started_at: string;
  ended_at: string | null;
  ended_by: "staff" | "clock_out" | null;
  overrun_alerted_at: string | null;
};

export function isBreakKind(value: unknown): value is BreakKind {
  return typeof value === "string" && (BREAK_KINDS as readonly string[]).includes(value);
}

function wholeNumber(value: string, min: number, max: number): number | null {
  if (!/^\d{1,4}$/.test(value.trim())) return null;
  const number = Number(value);
  return number >= min && number <= max ? number : null;
}

export function parseBreakSettings(raw: {
  alertsMode: string;
  breakAllowanceMinutes: string;
  errandAllowanceMinutes: string;
  deliveryAllowanceMinutes: string;
  riderTripAlertsEnabled: boolean;
}): { ok: true; value: BreakSettings } | { ok: false; error: string } {
  if (!(BREAK_ALERT_MODES as readonly string[]).includes(raw.alertsMode)) {
    return { ok: false, error: "Choose what the group sees about breaks." };
  }
  const breakMinutes = wholeNumber(raw.breakAllowanceMinutes, 5, 120);
  if (breakMinutes === null) return { ok: false, error: "Break length must be 5 to 120 minutes." };
  const errandMinutes = wholeNumber(raw.errandAllowanceMinutes, 5, 240);
  if (errandMinutes === null) return { ok: false, error: "Errand length must be 5 to 240 minutes." };
  const deliveryMinutes = wholeNumber(raw.deliveryAllowanceMinutes, 5, 240);
  if (deliveryMinutes === null) return { ok: false, error: "Delivery length must be 5 to 240 minutes." };
  return {
    ok: true,
    value: {
      alertsMode: raw.alertsMode as BreakAlertsMode,
      breakAllowanceMinutes: breakMinutes,
      errandAllowanceMinutes: errandMinutes,
      deliveryAllowanceMinutes: deliveryMinutes,
      riderTripAlertsEnabled: raw.riderTripAlertsEnabled
    }
  };
}

/** Whole minutes from one instant to another (never negative). */
export function minutesSince(fromIso: string, toIso: string): number {
  return Math.max(0, Math.floor((Date.parse(toIso) - Date.parse(fromIso)) / 60_000));
}

/**
 * How long this break may last. A rostered break length is the total for the
 * shift, so earlier breaks in the same shift use it up. Without one, each
 * break gets the owner's default. Errands and deliveries get their own default.
 */
export function breakAllowanceMinutes(input: {
  kind: BreakKind;
  rosterBreakMinutes: number;
  usedBreakMinutes: number;
  settings: Pick<BreakSettings, "breakAllowanceMinutes" | "errandAllowanceMinutes" | "deliveryAllowanceMinutes">;
}): number {
  if (input.kind === "errand") return input.settings.errandAllowanceMinutes;
  if (input.kind === "delivery") return input.settings.deliveryAllowanceMinutes;
  if (input.rosterBreakMinutes > 0) return Math.max(0, input.rosterBreakMinutes - input.usedBreakMinutes);
  return input.settings.breakAllowanceMinutes;
}

/** Minutes of breaks and errands per session (an open one counts up to now). */
export function breakMinutesBySession(
  breaks: ReadonlyArray<Pick<StaffBreak, "session_id" | "kind" | "started_at" | "ended_at">>,
  nowIso: string
): Map<string, Record<BreakKind, number>> {
  const totals = new Map<string, Record<BreakKind, number>>();
  for (const item of breaks) {
    const current = totals.get(item.session_id) ?? { break: 0, errand: 0, delivery: 0 };
    current[item.kind] += minutesSince(item.started_at, item.ended_at ?? nowIso);
    totals.set(item.session_id, current);
  }
  return totals;
}

/** Minutes over the allowance, or 0. */
export function overrunMinutes(item: Pick<StaffBreak, "allowance_minutes" | "started_at" | "ended_at">, nowIso: string) {
  return Math.max(0, minutesSince(item.started_at, item.ended_at ?? nowIso) - item.allowance_minutes);
}

/** Open breaks past their allowance plus the grace, not yet alerted. */
export function findOverruns<T extends Pick<StaffBreak, "allowance_minutes" | "started_at" | "ended_at" | "overrun_alerted_at">>(
  breaks: ReadonlyArray<T>,
  nowIso: string
): T[] {
  return breaks.filter(
    (item) => !item.ended_at && !item.overrun_alerted_at && overrunMinutes(item, nowIso) > BREAK_OVERRUN_GRACE_MINUTES
  );
}

function namesList(names: ReadonlyArray<string>): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;
}

function whatFor(kind: BreakKind, reason: string | null) {
  if (kind === "break") return "on break";
  const detail = reason ? ` (${reason})` : "";
  return kind === "errand" ? `out on an errand${detail}` : `out for delivery${detail}`;
}

const KIND_ICONS: Record<BreakKind, string> = { break: "☕", errand: "🛍️", delivery: "🛵" };

/** Group post when someone starts a break or errand. */
export function breakStartMessage(input: {
  restaurantName: string;
  staffName: string;
  kind: BreakKind;
  reason: string | null;
  time: string;
  allowanceMinutes: number;
  /** Who is still at the cafe (clocked in, not away). */
  stillOnShift: ReadonlyArray<string>;
}): string {
  const icon = KIND_ICONS[input.kind];
  const coverage =
    input.stillOnShift.length === 0
      ? " · ⚠️ no one else at the cafe"
      : ` · still on shift: ${namesList(input.stillOnShift)}`;
  return `${icon} ${input.restaurantName}: ${input.staffName} ${whatFor(input.kind, input.reason)} at ${input.time} (${input.allowanceMinutes} min)${coverage}`;
}

/** Group post when someone taps "I'm back". */
export function breakEndMessage(input: {
  restaurantName: string;
  staffName: string;
  kind: BreakKind;
  time: string;
  minutes: number;
  overMinutes: number;
}): string {
  const over = input.overMinutes > BREAK_OVERRUN_GRACE_MINUTES ? ` · ${input.overMinutes} min over` : "";
  return `↩️ ${input.restaurantName}: ${input.staffName} back from ${BREAK_KIND_LABELS[input.kind].toLowerCase()} at ${input.time} (${input.minutes} min)${over}`;
}

/** One alert for everyone whose break or errand has run over. */
export function breakOverrunMessage(input: {
  restaurantName: string;
  people: ReadonlyArray<{ name: string; kind: BreakKind; reason: string | null; startedAt: string; minutes: number; allowanceMinutes: number }>;
}): string {
  const lines = input.people.map(
    (person) =>
      `• ${person.name}: ${whatFor(person.kind, person.reason)} since ${person.startedAt}, ${person.minutes} min (allowed ${person.allowanceMinutes})`
  );
  return [`⏰ ${input.restaurantName}: break running over`, ...lines].join("\n");
}

/** Staff phone text when no one else would be left at the cafe. */
export function aloneWarning(kind: BreakKind): string {
  const going = kind === "break" ? "go on break" : kind === "delivery" ? "go out to deliver" : "go out";
  return `No one else is clocked in at the cafe right now. If you ${going}, the group will see the cafe is unattended.`;
}

/** Group post when a clocked-in staff member who is a rider leaves with or finishes an order. */
export function riderTripMessage(input: {
  restaurantName: string;
  staffName: string;
  action: "picked_up" | "delivered" | "failed";
  orderRef: string;
  area: string | null;
  time: string;
}): string {
  if (input.action === "picked_up") {
    return `🛵 ${input.restaurantName}: ${input.staffName} out with order ${input.orderRef}${input.area ? ` (${input.area})` : ""} at ${input.time}`;
  }
  if (input.action === "delivered") {
    return `✅ ${input.restaurantName}: ${input.staffName} delivered order ${input.orderRef} at ${input.time}, heading back`;
  }
  return `❌ ${input.restaurantName}: ${input.staffName} couldn't deliver order ${input.orderRef} (${input.time}), heading back`;
}

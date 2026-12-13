// Closing checklists (staff/admin path). Pure helpers shared by the
// dashboard, the private staff link page and tests. Keep this file free of
// server-only imports.

export const CHECKLIST_NAME_MAX = 60;
export const CHECKLIST_LABEL_MAX = 120;
export const CHECKLIST_ITEMS_MAX = 25;
export const CHECKLISTS_MAX = 10;
export const CHECKLIST_SKIP_REASON_MAX = 200;

export const CHECKLIST_MOMENTS = ["clock_in", "clock_out"] as const;
export type ChecklistMoment = (typeof CHECKLIST_MOMENTS)[number];

export const CHECKLIST_MOMENT_LABELS: Record<ChecklistMoment, string> = {
  clock_in: "Start of shift",
  clock_out: "End of shift"
};

export function isChecklistMoment(value: unknown): value is ChecklistMoment {
  return (CHECKLIST_MOMENTS as ReadonlyArray<unknown>).includes(value);
}

export type ChecklistItem = { id: string; label: string; sort_order: number };

export type Checklist = {
  id: string;
  name: string;
  moment: ChecklistMoment;
  shift_template_id: string | null;
  active: boolean;
  items: ChecklistItem[];
  /** When the list was made; a start-of-shift list made after someone clocked in isn't theirs that shift. */
  created_at?: string | null;
};

export type ChecklistRun = {
  id: string;
  staff_id: string;
  session_id: string;
  work_date: string;
  checklist_id: string | null;
  checklist_name: string;
  item_count: number | null;
  done_count: number | null;
  missed_items: string[] | null;
  skip_reason: string | null;
  closed_at: string | null;
  closed_by: "staff" | "manager" | null;
  completed_at: string | null;
  covering: boolean;
};

/** Duties as the staff page shows them: each with whether it's ticked. */
export type ChecklistView = {
  id: string;
  name: string;
  moment: ChecklistMoment;
  /** Doing it for owners who aren't working, e.g. "Ali: on leave". */
  coveringFor?: string | null;
  /** doneAt: when it was ticked (ISO), null while not done. */
  items: { id: string; label: string; done: boolean; doneAt: string | null }[];
};

/** What one checklist looked like at clock-out. */
export type ChecklistOutcome = {
  checklistId: string;
  name: string;
  itemCount: number;
  doneCount: number;
  missed: string[];
  /** When the last duty was ticked, if every duty is done. */
  completedAt: string | null;
};

type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

function cleanLine(line: string): string {
  return line
    .replace(/^\s*(?:[-*•]|\[\s?[xX]?\s?\]|\d{1,2}[.)])\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function labelKey(label: string): string {
  return label.toLocaleLowerCase("en").replace(/\s+/g, " ").trim();
}

/**
 * Duties from a text box, one per line. List markers ("-", "1.", "[ ]") are
 * dropped, blank lines and repeats are ignored.
 */
export function parseChecklistItems(text: string): ParseResult<string[]> {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    const label = cleanLine(raw);
    if (!label) continue;
    if (label.length > CHECKLIST_LABEL_MAX) {
      return { ok: false, error: `Keep each duty under ${CHECKLIST_LABEL_MAX} characters.` };
    }
    const key = labelKey(label);
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(label);
  }
  if (items.length === 0) return { ok: false, error: "Add at least one duty, one per line." };
  if (items.length > CHECKLIST_ITEMS_MAX) {
    return { ok: false, error: `A checklist can have up to ${CHECKLIST_ITEMS_MAX} duties.` };
  }
  return { ok: true, value: items };
}

export function parseChecklistName(value: string): ParseResult<string> {
  const name = value.replace(/\s+/g, " ").trim();
  if (!name) return { ok: false, error: "Give the checklist a name, e.g. Closing." };
  if (name.length > CHECKLIST_NAME_MAX) {
    return { ok: false, error: `Keep the name under ${CHECKLIST_NAME_MAX} characters.` };
  }
  return { ok: true, value: name };
}

/**
 * How to turn the saved duties into the wanted ones without losing ticks
 * already made this shift: duties whose text is unchanged keep their id.
 */
export function planItemChanges(
  existing: { id: string; label: string }[],
  wanted: string[]
): {
  keep: { id: string; label: string; sort_order: number }[];
  insert: { label: string; sort_order: number }[];
  remove: string[];
} {
  const byKey = new Map<string, { id: string; label: string }[]>();
  for (const item of existing) {
    const key = labelKey(item.label);
    byKey.set(key, [...(byKey.get(key) ?? []), item]);
  }
  const keep: { id: string; label: string; sort_order: number }[] = [];
  const insert: { label: string; sort_order: number }[] = [];
  wanted.forEach((label, sort_order) => {
    const match = byKey.get(labelKey(label))?.shift();
    if (match) keep.push({ id: match.id, label, sort_order });
    else insert.push({ label, sort_order });
  });
  const kept = new Set(keep.map((item) => item.id));
  return { keep, insert, remove: existing.filter((item) => !kept.has(item.id)).map((item) => item.id) };
}

/**
 * The active checklists for someone's shift: those for every shift, plus
 * those tied to a shift template they're rostered on that day. Opening
 * (start-of-shift) lists come first.
 */
export function checklistsForShift(checklists: Checklist[], rosteredTemplateIds: Iterable<string>): Checklist[] {
  const templates = new Set(rosteredTemplateIds);
  const order = (checklist: Checklist) => (checklist.moment === "clock_in" ? 0 : 1);
  return checklists
    .filter(
      (checklist) =>
        checklist.active &&
        checklist.items.length > 0 &&
        (checklist.shift_template_id === null || templates.has(checklist.shift_template_id))
    )
    .sort((a, b) => order(a) - order(b));
}

/**
 * Whether a list counts for a shift that began at `clockInAt`. A
 * start-of-shift list made after the person clocked in was never shown to
 * them at clock-in, so it isn't held against them (what they tick still
 * counts). End-of-shift lists are shown at clock-out, so they always count.
 */
export function countsForShift(checklist: Pick<Checklist, "moment" | "created_at">, clockInAt: string): boolean {
  if (checklist.moment !== "clock_in" || !checklist.created_at) return true;
  const created = Date.parse(checklist.created_at);
  const clockIn = Date.parse(clockInAt);
  if (Number.isNaN(created) || Number.isNaN(clockIn)) return true;
  return created <= clockIn;
}

/**
 * Done and missed duties for one checklist, in the checklist's order.
 * `ticks` maps each ticked duty to when it was ticked.
 */
export function checklistOutcome(checklist: Checklist, ticks: Map<string, string>): ChecklistOutcome {
  const items = [...checklist.items].sort((a, b) => a.sort_order - b.sort_order);
  const missed = items.filter((item) => !ticks.has(item.id)).map((item) => item.label);
  const times = items.map((item) => ticks.get(item.id)).filter((time): time is string => Boolean(time));
  return {
    checklistId: checklist.id,
    name: checklist.name,
    itemCount: items.length,
    doneCount: items.length - missed.length,
    missed,
    completedAt:
      items.length > 0 && missed.length === 0
        ? times.reduce((latest, time) => (Date.parse(time) > Date.parse(latest) ? time : latest))
        : null
  };
}

export function checklistView(checklist: Checklist, ticks: Map<string, string>): ChecklistView {
  return {
    id: checklist.id,
    name: checklist.name,
    moment: checklist.moment,
    items: [...checklist.items]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((item) => ({ id: item.id, label: item.label, done: ticks.has(item.id), doneAt: ticks.get(item.id) ?? null }))
  };
}

export function missedCount(views: ChecklistView[]): number {
  return views.reduce((sum, view) => sum + view.items.filter((item) => !item.done).length, 0);
}

/** WhatsApp alert when someone clocks out with duties not done. */
export function checklistMissedAlertMessage(input: {
  restaurantName: string;
  staffName: string;
  time: string;
  outcomes: ChecklistOutcome[];
  reason: string | null;
}): string {
  const missed = input.outcomes.filter((outcome) => outcome.missed.length > 0);
  const lines = [`⚠️ ${input.restaurantName}: ${input.staffName} clocked out at ${input.time} with duties not done.`];
  for (const outcome of missed) {
    lines.push(`${outcome.name} (${outcome.doneCount}/${outcome.itemCount} done). Not done: ${outcome.missed.join(", ")}`);
  }
  lines.push(input.reason ? `Reason: ${input.reason}` : "No reason given.");
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Start-of-shift deadline
// ---------------------------------------------------------------------------

export const OPENING_DEADLINE_DEFAULT_MINUTES = 45;
export const OPENING_DEADLINE_MIN_MINUTES = 10;
export const OPENING_DEADLINE_MAX_MINUTES = 240;

/** Minutes from the form, or an error. */
export function parseOpeningDeadline(value: string): ParseResult<number> {
  const minutes = Number(value.trim());
  if (
    !Number.isInteger(minutes) ||
    minutes < OPENING_DEADLINE_MIN_MINUTES ||
    minutes > OPENING_DEADLINE_MAX_MINUTES
  ) {
    return {
      ok: false,
      error: `Give the start-of-shift deadline in whole minutes, ${OPENING_DEADLINE_MIN_MINUTES} to ${OPENING_DEADLINE_MAX_MINUTES}.`
    };
  }
  return { ok: true, value: minutes };
}

/**
 * When a start-of-shift list is due: the deadline after clock-in, or after
 * the person took the list for the day if that was later.
 */
export function openingDueAt(input: { clockInAt: string; coveredAt?: string | null; minutes: number }): number {
  const clockIn = Date.parse(input.clockInAt);
  const covered = input.coveredAt ? Date.parse(input.coveredAt) : Number.NaN;
  const start = Number.isNaN(covered) ? clockIn : Math.max(clockIn, covered);
  return start + input.minutes * 60_000;
}

/** WhatsApp alert when start-of-shift duties aren't done in time. */
export function openingOverdueMessage(input: {
  restaurantName: string;
  staffName: string;
  clockInTime: string;
  minutes: number;
  outcomes: ChecklistOutcome[];
}): string {
  const lines = [
    `⏰ ${input.restaurantName}: ${input.staffName} clocked in at ${input.clockInTime} and start-of-shift duties aren't done after ${input.minutes} min.`
  ];
  for (const outcome of input.outcomes) {
    lines.push(`${outcome.name} (${outcome.doneCount}/${outcome.itemCount} done). Not done: ${outcome.missed.join(", ")}`);
  }
  return lines.join("\n");
}

/** "5/7 done" style summary for a closed run. */
export function runSummary(run: Pick<ChecklistRun, "closed_at" | "item_count" | "done_count">): string {
  if (!run.closed_at || run.item_count === null || run.done_count === null) return "Still on shift";
  if (run.item_count === 0) return "Nothing to do";
  return run.done_count === run.item_count ? `All ${run.item_count} done` : `${run.done_count}/${run.item_count} done`;
}

// ---------------------------------------------------------------------------
// Owners and cover
// ---------------------------------------------------------------------------

export const CHECKLIST_OWNERS_MAX = 20;
/** Minutes after the first "nobody owns it" post before one reminder. */
export const CHECKLIST_COVER_REMINDER_MINUTES = 30;

export type OwnerAbsence = "leave" | "day_off" | "not_on_shift" | "not_clocked_in" | "left";

export const OWNER_ABSENCE_LABELS: Record<OwnerAbsence, string> = {
  leave: "on leave",
  day_off: "day off",
  not_on_shift: "not on this shift",
  not_clocked_in: "not clocked in",
  left: "no longer works here"
};

/** What the app knows about one owner on one work date. */
export type OwnerDay = {
  /** Employed that day (not left, joined already). */
  employed: boolean;
  onLeave: boolean;
  /** Clocked in on that work date (still in or already out). */
  clockedIn: boolean;
  /** A "day off" entry on the roster. */
  rosterDayOff: boolean;
  /** Their usual weekly day off, with no shift rostered that day. */
  usualDayOff: boolean;
  /** Start of their first rostered shift that counts for the list (the list's shift, if it has one). */
  shiftStartIso: string | null;
};

/**
 * Why an owner won't do a list today, or null when they're working (or may
 * still arrive). A list tied to a shift counts only owners rostered on that
 * shift; one for every shift counts anyone clocked in, and someone with no
 * roster that day is taken to be working unless on leave or their day off.
 * Someone rostered who hasn't clocked in counts as absent only after the
 * no-show grace, so a few minutes late raises nothing.
 */
export function ownerAbsence(
  day: OwnerDay,
  input: { nowIso: string; graceMinutes: number; tiedToShift: boolean }
): OwnerAbsence | null {
  if (!day.employed) return "left";
  const overdue = (start: string) => Date.parse(input.nowIso) >= Date.parse(start) + input.graceMinutes * 60_000;
  if (input.tiedToShift) {
    if (!day.shiftStartIso) return day.onLeave ? "leave" : day.rosterDayOff ? "day_off" : "not_on_shift";
    if (day.clockedIn) return null;
    if (day.onLeave) return "leave";
    return overdue(day.shiftStartIso) ? "not_clocked_in" : null;
  }
  if (day.clockedIn) return null;
  if (day.onLeave) return "leave";
  if (day.rosterDayOff) return "day_off";
  if (day.shiftStartIso) return overdue(day.shiftStartIso) ? "not_clocked_in" : null;
  if (day.usualDayOff) return "day_off";
  return null;
}

/** "Ali: on leave, Sara: day off" */
export function absentNote(
  ownerIds: string[],
  absences: Map<string, OwnerAbsence | null>,
  names: Map<string, string>
): string {
  return ownerIds
    .map((id) => {
      const absence = absences.get(id);
      return `${names.get(id) ?? "Former staff"}: ${absence ? OWNER_ABSENCE_LABELS[absence] : "working"}`;
    })
    .join(", ");
}

export type ChecklistCover = { coveredBy: string | null; absentNote: string | null };

export type ChecklistDay = {
  checklists: Checklist[];
  /** Checklist id -> owner staff ids. */
  owners: Map<string, string[]>;
  /** Checklist id -> today's cover. */
  covers: Map<string, ChecklistCover>;
  /** Checklist id -> owner id -> absence (only computed when needed). */
  absences: Map<string, Map<string, OwnerAbsence | null>> | null;
  names: Map<string, string>;
};

/** What the staff page gets while someone is clocked in. */
export type SessionChecklists = {
  views: ChecklistView[];
  /** Lists with no owner working that this person can take. */
  takeable: { id: string; name: string; moment: ChecklistMoment; absentNote: string; itemCount: number }[];
  /** Their own lists someone else is doing today. */
  coveredByOthers: { id: string; name: string; coveredByName: string }[];
};

export const NO_SESSION_CHECKLISTS: SessionChecklists = { views: [], takeable: [], coveredByOthers: [] };

export type ChecklistPlan = {
  /** Lists this person ticks today. */
  mine: { checklist: Checklist; covering: boolean; coveringFor: string | null }[];
  /** Lists with no owner working that this person can take ("I'll do it today"). */
  takeable: { checklist: Checklist; absentNote: string }[];
  /** Their own lists someone else is doing today. */
  coveredByOthers: { checklist: Checklist; coveredByName: string }[];
};

/** Whether every owner of a list is away (it has owners). */
export function hasNoOwnerWorking(day: ChecklistDay, checklistId: string): boolean {
  const owners = day.owners.get(checklistId) ?? [];
  const absences = day.absences?.get(checklistId);
  return owners.length > 0 && Boolean(absences) && owners.every((id) => absences?.get(id) != null);
}

/**
 * What one person on shift sees. Lists without owners are everyone's, as
 * before. A list with owners is theirs, unless someone else took it for the
 * day; when no owner is working, anyone it applies to can take it.
 */
export function planChecklists(
  day: ChecklistDay,
  viewer: { staffId: string; rosteredTemplateIds: Iterable<string> }
): ChecklistPlan {
  const plan: ChecklistPlan = { mine: [], takeable: [], coveredByOthers: [] };
  for (const checklist of checklistsForShift(day.checklists, viewer.rosteredTemplateIds)) {
    const owners = day.owners.get(checklist.id) ?? [];
    if (owners.length === 0) {
      plan.mine.push({ checklist, covering: false, coveringFor: null });
      continue;
    }
    const cover = day.covers.get(checklist.id);
    const isOwner = owners.includes(viewer.staffId);
    if (cover?.coveredBy) {
      if (cover.coveredBy === viewer.staffId) {
        plan.mine.push({ checklist, covering: !isOwner, coveringFor: isOwner ? null : cover.absentNote });
      } else if (isOwner) {
        plan.coveredByOthers.push({ checklist, coveredByName: day.names.get(cover.coveredBy) ?? "Someone" });
      }
      continue;
    }
    if (isOwner) {
      plan.mine.push({ checklist, covering: false, coveringFor: null });
    } else if (hasNoOwnerWorking(day, checklist.id)) {
      plan.takeable.push({
        checklist,
        absentNote: absentNote(owners, day.absences?.get(checklist.id) ?? new Map(), day.names)
      });
    }
  }
  return plan;
}

export function ownerMissingAlertMessage(input: {
  restaurantName: string;
  checklistName: string;
  absentNote: string;
  reminder: boolean;
}): string {
  return input.reminder
    ? `⏰ ${input.restaurantName}: still nobody has taken ${input.checklistName} today (${input.absentNote}). Ask someone on shift to tap "I'll do it today" on their staff page.`
    : `📋 ${input.restaurantName}: nobody owns ${input.checklistName} today (${input.absentNote}). Ask someone on shift to tap "I'll do it today" on their staff page.`;
}

export function coverTakenMessage(input: {
  restaurantName: string;
  staffName: string;
  checklistName: string;
  absentNote: string | null;
}): string {
  return `✅ ${input.restaurantName}: ${input.staffName} is doing ${input.checklistName} today${
    input.absentNote ? ` (${input.absentNote})` : ""
  }.`;
}

// ---------------------------------------------------------------------------
// Admin form helpers
// ---------------------------------------------------------------------------

const NAME_EXAMPLES: Record<ChecklistMoment, string[]> = {
  clock_in: ["Opening", "Morning prep", "Start of shift"],
  clock_out: ["Closing", "Night close", "End of shift"]
};

/** An example name that isn't already one of the restaurant's lists, so it doesn't read as a duplicate. */
export function exampleChecklistName(moment: ChecklistMoment, takenNames: string[]): string {
  const taken = new Set(takenNames.map((name) => name.trim().toLowerCase()));
  const examples = NAME_EXAMPLES[moment];
  return examples.find((name) => !taken.has(name.toLowerCase())) ?? examples[examples.length - 1];
}

/** Rows that fit every duty plus one spare line, so nothing hides behind a scrollbar. */
export function dutiesRows(items: string[]): number {
  return Math.min(Math.max(items.length + 1, 6), CHECKLIST_ITEMS_MAX + 1);
}

// ---------------------------------------------------------------------------
// Tick times
// ---------------------------------------------------------------------------

/** Ticks this many minutes apart or closer count as "ticked all at once"... */
export const TICK_BURST_MINUTES = 2;
/** ...on a shift with at least this many duties ticked (a short list ticked quickly is normal). */
export const TICK_BURST_MIN_TICKS = 4;

/**
 * Whether every duty of a shift was ticked within a couple of minutes, which
 * usually means ticked from memory at the end rather than as each was done.
 */
export function tickedAllAtOnce(tickTimes: string[]): boolean {
  const times = tickTimes.map((time) => Date.parse(time)).filter((time) => !Number.isNaN(time));
  if (times.length < TICK_BURST_MIN_TICKS) return false;
  return Math.max(...times) - Math.min(...times) <= TICK_BURST_MINUTES * 60_000;
}

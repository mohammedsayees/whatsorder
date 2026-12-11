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
};

/** Duties as the staff page shows them: each with whether it's ticked. */
export type ChecklistView = {
  id: string;
  name: string;
  moment: ChecklistMoment;
  items: { id: string; label: string; done: boolean }[];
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
      .map((item) => ({ id: item.id, label: item.label, done: ticks.has(item.id) }))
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

/** "5/7 done" style summary for a closed run. */
export function runSummary(run: Pick<ChecklistRun, "closed_at" | "item_count" | "done_count">): string {
  if (!run.closed_at || run.item_count === null || run.done_count === null) return "Still on shift";
  if (run.item_count === 0) return "Nothing to do";
  return run.done_count === run.item_count ? `All ${run.item_count} done` : `${run.done_count}/${run.item_count} done`;
}

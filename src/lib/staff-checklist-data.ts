import "server-only";

import {
  isChecklistMoment,
  checklistOutcome,
  checklistView,
  checklistsForShift,
  type Checklist,
  type ChecklistItem,
  type ChecklistOutcome,
  type ChecklistRun,
  type ChecklistView
} from "@/lib/staff-checklist";
import { getRosterEntries } from "@/lib/staff-roster-data";
import { getSupabaseAdmin } from "@/lib/supabase";

// Closing checklist reads and writes. Callers must already have checked the
// session's role or resolved the staff link for this phone; every query is
// scoped by restaurant_id.

export const RUN_COLUMNS =
  "id,staff_id,session_id,work_date,checklist_id,checklist_name,item_count,done_count,missed_items,skip_reason,closed_at,closed_by,completed_at";

function requireAdmin() {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("Checklists are unavailable.");
  return admin;
}

/** Every checklist of the restaurant, with its duties in order. */
export async function getChecklists(restaurantId: string): Promise<Checklist[]> {
  const admin = requireAdmin();
  const [lists, items] = await Promise.all([
    admin
      .from("staff_checklists")
      .select("id,name,moment,shift_template_id,active")
      .eq("restaurant_id", restaurantId)
      .order("created_at", { ascending: true })
      .limit(50),
    admin
      .from("staff_checklist_items")
      .select("id,checklist_id,label,sort_order")
      .eq("restaurant_id", restaurantId)
      .order("sort_order", { ascending: true })
      .limit(2000)
  ]);
  if (lists.error || items.error) throw new Error("Checklists could not be loaded.");
  const byList = new Map<string, ChecklistItem[]>();
  for (const item of (items.data ?? []) as (ChecklistItem & { checklist_id: string })[]) {
    byList.set(item.checklist_id, [
      ...(byList.get(item.checklist_id) ?? []),
      { id: item.id, label: item.label, sort_order: item.sort_order }
    ]);
  }
  return ((lists.data ?? []) as (Omit<Checklist, "items" | "moment"> & { moment: string })[]).map((list) => ({
    ...list,
    moment: isChecklistMoment(list.moment) ? list.moment : "clock_out",
    items: byList.get(list.id) ?? []
  }));
}

/** The active checklists for someone's shift on a work date. */
export async function getChecklistsForShift(restaurantId: string, staffId: string, workDate: string): Promise<Checklist[]> {
  const [checklists, roster] = await Promise.all([
    getChecklists(restaurantId),
    getRosterEntries(restaurantId, workDate, workDate, staffId)
  ]);
  const templateIds = roster
    .filter((entry) => entry.entry_kind === "shift" && entry.template_id)
    .map((entry) => entry.template_id as string);
  return checklistsForShift(checklists, templateIds);
}

type RunRow = { id: string; checklist_id: string | null; closed_at: string | null };

async function getSessionRuns(restaurantId: string, sessionId: string) {
  const admin = requireAdmin();
  const { data, error } = await admin
    .from("staff_checklist_runs")
    .select("id,checklist_id,closed_at")
    .eq("restaurant_id", restaurantId)
    .eq("session_id", sessionId);
  if (error) throw new Error("Checklists could not be loaded.");
  const runs = (data ?? []) as RunRow[];
  // Run id -> ticked duty id -> when it was ticked.
  const ticks = new Map<string, Map<string, string>>();
  if (runs.length > 0) {
    const { data: tickRows, error: tickError } = await admin
      .from("staff_checklist_ticks")
      .select("run_id,item_id,checked_at")
      .eq("restaurant_id", restaurantId)
      .in(
        "run_id",
        runs.map((run) => run.id)
      );
    if (tickError) throw new Error("Checklists could not be loaded.");
    for (const tick of (tickRows ?? []) as { run_id: string; item_id: string | null; checked_at: string }[]) {
      if (!tick.item_id) continue;
      ticks.set(tick.run_id, (ticks.get(tick.run_id) ?? new Map()).set(tick.item_id, tick.checked_at));
    }
  }
  return { runs, ticks };
}

/** What the staff page shows while someone is clocked in. */
export async function getChecklistViewsForSession(
  restaurantId: string,
  session: { id: string; staff_id: string; work_date: string }
): Promise<ChecklistView[]> {
  const [checklists, { runs, ticks }] = await Promise.all([
    getChecklistsForShift(restaurantId, session.staff_id, session.work_date),
    getSessionRuns(restaurantId, session.id)
  ]);
  return checklists.map((checklist) => {
    const run = runs.find((candidate) => candidate.checklist_id === checklist.id);
    return checklistView(checklist, (run && ticks.get(run.id)) || new Map());
  });
}

/** The run for this session and checklist, made if it isn't there yet. */
async function ensureRun(input: {
  restaurantId: string;
  staffId: string;
  sessionId: string;
  workDate: string;
  checklist: Pick<Checklist, "id" | "name">;
}): Promise<RunRow> {
  const admin = requireAdmin();
  const { error } = await admin.from("staff_checklist_runs").upsert(
    {
      restaurant_id: input.restaurantId,
      staff_id: input.staffId,
      session_id: input.sessionId,
      work_date: input.workDate,
      checklist_id: input.checklist.id,
      checklist_name: input.checklist.name
    },
    { onConflict: "session_id,checklist_id", ignoreDuplicates: true }
  );
  if (error) throw new Error("The checklist could not be saved.");
  const { data, error: readError } = await admin
    .from("staff_checklist_runs")
    .select("id,checklist_id,closed_at")
    .eq("restaurant_id", input.restaurantId)
    .eq("session_id", input.sessionId)
    .eq("checklist_id", input.checklist.id)
    .maybeSingle();
  if (readError || !data) throw new Error("The checklist could not be saved.");
  return data as RunRow;
}

/**
 * Tick or untick one duty for the person's open session. Returns false when
 * the duty isn't on a checklist for this shift (or the checklist is closed).
 */
export async function setChecklistTick(input: {
  restaurantId: string;
  staffId: string;
  session: { id: string; work_date: string };
  checklistId: string;
  itemId: string;
  done: boolean;
}): Promise<boolean> {
  const checklists = await getChecklistsForShift(input.restaurantId, input.staffId, input.session.work_date);
  const checklist = checklists.find((candidate) => candidate.id === input.checklistId);
  const item = checklist?.items.find((candidate) => candidate.id === input.itemId);
  if (!checklist || !item) return false;
  const run = await ensureRun({
    restaurantId: input.restaurantId,
    staffId: input.staffId,
    sessionId: input.session.id,
    workDate: input.session.work_date,
    checklist
  });
  if (run.closed_at) return false;
  const admin = requireAdmin();
  if (input.done) {
    const { error } = await admin.from("staff_checklist_ticks").upsert(
      { restaurant_id: input.restaurantId, run_id: run.id, item_id: item.id, label: item.label },
      { onConflict: "run_id,item_id", ignoreDuplicates: true }
    );
    if (error) throw new Error("The checklist could not be saved.");
  } else {
    const { error } = await admin
      .from("staff_checklist_ticks")
      .delete()
      .eq("restaurant_id", input.restaurantId)
      .eq("run_id", run.id)
      .eq("item_id", item.id);
    if (error) throw new Error("The checklist could not be saved.");
  }
  return true;
}

/**
 * At clock-out: record, for every checklist of the shift, what was done and
 * what was missed. Runs that were already closed are left alone. Returns the
 * outcomes it recorded.
 */
export async function closeChecklistRuns(input: {
  restaurantId: string;
  staffId: string;
  sessionId: string;
  workDate: string;
  skipReason: string | null;
  closedBy: "staff" | "manager";
  closedAt?: string;
}): Promise<ChecklistOutcome[]> {
  const admin = requireAdmin();
  const [checklists, all, { runs, ticks }] = await Promise.all([
    getChecklistsForShift(input.restaurantId, input.staffId, input.workDate),
    getChecklists(input.restaurantId),
    getSessionRuns(input.restaurantId, input.sessionId)
  ]);
  // Checklists of the shift, plus any started this shift that has since been
  // switched off or moved to another shift: what was ticked still counts.
  const started = runs
    .filter((run) => run.checklist_id && !checklists.some((checklist) => checklist.id === run.checklist_id))
    .map((run) => all.find((checklist) => checklist.id === run.checklist_id))
    .filter((checklist): checklist is Checklist => Boolean(checklist && checklist.items.length > 0));

  const outcomes: ChecklistOutcome[] = [];
  const closedAt = input.closedAt ?? new Date().toISOString();
  for (const checklist of [...checklists, ...started]) {
    const run =
      runs.find((candidate) => candidate.checklist_id === checklist.id) ??
      (await ensureRun({
        restaurantId: input.restaurantId,
        staffId: input.staffId,
        sessionId: input.sessionId,
        workDate: input.workDate,
        checklist
      }));
    if (run.closed_at) continue;
    const outcome = checklistOutcome(checklist, ticks.get(run.id) ?? new Map());
    const { data, error } = await admin
      .from("staff_checklist_runs")
      .update({
        checklist_name: checklist.name,
        item_count: outcome.itemCount,
        done_count: outcome.doneCount,
        missed_items: outcome.missed,
        skip_reason: outcome.missed.length > 0 ? input.skipReason : null,
        closed_at: closedAt,
        closed_by: input.closedBy,
        completed_at: outcome.completedAt
      })
      .eq("id", run.id)
      .eq("restaurant_id", input.restaurantId)
      .is("closed_at", null)
      .select("id");
    if (error) throw new Error("The checklist could not be saved.");
    if (data && data.length > 0) outcomes.push(outcome);
  }
  return outcomes;
}

/** Checklist results since a date, newest first. */
export async function getRecentRuns(restaurantId: string, fromDate: string): Promise<ChecklistRun[]> {
  const { data, error } = await requireAdmin()
    .from("staff_checklist_runs")
    .select(RUN_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .gte("work_date", fromDate)
    .order("work_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw new Error("Checklist results could not be loaded.");
  return (data ?? []) as ChecklistRun[];
}

export async function getChecklistAlertsEnabled(restaurantId: string): Promise<boolean> {
  const { data, error } = await requireAdmin()
    .from("staff_attendance_settings")
    .select("checklist_alerts_enabled")
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (error) throw new Error("Checklist settings could not be loaded.");
  return Boolean(data?.checklist_alerts_enabled);
}

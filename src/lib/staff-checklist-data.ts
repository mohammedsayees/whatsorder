import "server-only";

import { getRestaurantLocalization } from "@/lib/localization";
import {
  CHECKLIST_COVER_REMINDER_MINUTES,
  absentNote,
  isChecklistMoment,
  checklistOutcome,
  checklistView,
  checklistsForShift,
  countsForShift,
  hasNoOwnerWorking,
  ownerAbsence,
  OPENING_DEADLINE_DEFAULT_MINUTES,
  openingDueAt,
  openingOverdueMessage,
  ownerMissingAlertMessage,
  planChecklists,
  type Checklist,
  type ChecklistCover,
  type ChecklistDay,
  type ChecklistItem,
  type ChecklistOutcome,
  type ChecklistPlan,
  type ChecklistRun,
  type OwnerAbsence,
  type SessionChecklists,
  type OwnerDay
} from "@/lib/staff-checklist";
import { sendStaffAlert, staffAlertHasTargets } from "@/lib/staff-alerts";
import { formatRestaurantTime } from "@/lib/date-time";
import { isoToLocal } from "@/lib/staff-attendance";
import { getLateRules } from "@/lib/staff-attendance-data";
import { firstShiftWindow } from "@/lib/staff-late";
import { staffAlertNeedsRetry } from "@/lib/staff-team-alerts";
import { getApprovedLeave } from "@/lib/staff-leave-data";
import { isoWeekday, worksOn } from "@/lib/staff-roster";
import { getRosterEntries } from "@/lib/staff-roster-data";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { RestaurantLocalization } from "@/lib/types";

// Checklist reads and writes. Callers must already have checked the
// session's role or resolved the staff link for this phone; every query is
// scoped by restaurant_id.

export const RUN_COLUMNS =
  "id,staff_id,session_id,work_date,checklist_id,checklist_name,item_count,done_count,missed_items,skip_reason,closed_at,closed_by,completed_at,covering";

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
      .select("id,name,moment,shift_template_id,active,created_at")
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

type CoverRow = {
  id: string;
  checklist_id: string;
  covered_by_staff_id: string | null;
  covered_at?: string | null;
  absent_note: string | null;
  alerted_at: string | null;
  reminded_at: string | null;
};

const COVER_COLUMNS = "id,checklist_id,covered_by_staff_id,covered_at,absent_note,alerted_at,reminded_at";

/** Checklist id -> owner staff ids. */
export async function getChecklistOwners(restaurantId: string): Promise<Map<string, string[]>> {
  const { data, error } = await requireAdmin()
    .from("staff_checklist_owners")
    .select("checklist_id,staff_id")
    .eq("restaurant_id", restaurantId)
    .limit(2000);
  if (error) throw new Error("Checklists could not be loaded.");
  const owners = new Map<string, string[]>();
  for (const row of (data ?? []) as { checklist_id: string; staff_id: string }[]) {
    owners.set(row.checklist_id, [...(owners.get(row.checklist_id) ?? []), row.staff_id]);
  }
  return owners;
}

async function getCoverRows(restaurantId: string, workDate: string): Promise<CoverRow[]> {
  const { data, error } = await requireAdmin()
    .from("staff_checklist_covers")
    .select(COVER_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .eq("work_date", workDate)
    .limit(200);
  if (error) throw new Error("Checklists could not be loaded.");
  return (data ?? []) as CoverRow[];
}

type OwnerRow = {
  id: string;
  full_name: string;
  status: string;
  joining_date: string;
  leaving_date: string | null;
  weekly_day_off: number | null;
};

async function getStaffRows(restaurantId: string, ids: string[]): Promise<OwnerRow[]> {
  if (ids.length === 0) return [];
  const { data, error } = await requireAdmin()
    .from("staff_members")
    .select("id,full_name,status,joining_date,leaving_date,weekly_day_off")
    .eq("restaurant_id", restaurantId)
    .in("id", ids);
  if (error) throw new Error("Checklists could not be loaded.");
  return (data ?? []) as OwnerRow[];
}

async function getRestaurantClock(restaurantId: string) {
  const { data } = await requireAdmin()
    .from("restaurants")
    .select("name,country_code,currency_code,locale,phone_country_code,time_zone")
    .eq("id", restaurantId)
    .maybeSingle();
  const localized = data as (Partial<RestaurantLocalization> & { name?: string; phone_country_code?: string | null }) | null;
  return { localized, utcOffset: getRestaurantLocalization(localized).utcOffset };
}

/**
 * Why each owner of each owned list is away on a work date (null = working
 * or may still arrive). Loads roster, leave, clock-ins and staff rows for the
 * owners only.
 */
async function getOwnerAbsences(input: {
  restaurantId: string;
  workDate: string;
  nowIso: string;
  checklists: Checklist[];
  owners: Map<string, string[]>;
  staff: OwnerRow[];
  utcOffset?: string;
}): Promise<Map<string, Map<string, OwnerAbsence | null>>> {
  const ownerIds = [...new Set([...input.owners.values()].flat())];
  const absences = new Map<string, Map<string, OwnerAbsence | null>>();
  if (ownerIds.length === 0) return absences;
  const [entries, leave, sessions, rules, utcOffset] = await Promise.all([
    getRosterEntries(input.restaurantId, input.workDate, input.workDate),
    getApprovedLeave(input.restaurantId, input.workDate, input.workDate),
    requireAdmin()
      .from("staff_attendance_sessions")
      .select("staff_id")
      .eq("restaurant_id", input.restaurantId)
      .eq("work_date", input.workDate)
      .in("staff_id", ownerIds)
      .limit(2000),
    getLateRules(input.restaurantId),
    input.utcOffset ? Promise.resolve(input.utcOffset) : getRestaurantClock(input.restaurantId).then((clock) => clock.utcOffset)
  ]);
  if (sessions.error) throw new Error("Checklists could not be loaded.");
  const onLeave = new Set(leave.map((request) => request.staff_id));
  const clockedIn = new Set(((sessions.data ?? []) as { staff_id: string }[]).map((row) => row.staff_id));
  const staff = new Map(input.staff.map((member) => [member.id, member]));
  const weekday = isoWeekday(input.workDate);

  for (const checklist of input.checklists) {
    const ids = input.owners.get(checklist.id) ?? [];
    if (ids.length === 0) continue;
    const tied = checklist.shift_template_id !== null;
    const byOwner = new Map<string, OwnerAbsence | null>();
    for (const ownerId of ids) {
      const member = staff.get(ownerId);
      const own = entries.filter((entry) => entry.staff_id === ownerId);
      const shifts = own.filter(
        (entry) => entry.entry_kind === "shift" && (!tied || entry.template_id === checklist.shift_template_id)
      );
      const day: OwnerDay = {
        employed: Boolean(member && member.status !== "left" && worksOn(member, input.workDate)),
        onLeave: onLeave.has(ownerId),
        clockedIn: clockedIn.has(ownerId),
        rosterDayOff: own.some((entry) => entry.entry_kind === "day_off"),
        usualDayOff:
          Boolean(member?.weekly_day_off && member.weekly_day_off === weekday) &&
          !own.some((entry) => entry.entry_kind === "shift"),
        shiftStartIso: firstShiftWindow(input.workDate, shifts, utcOffset)?.startIso ?? null
      };
      byOwner.set(
        ownerId,
        ownerAbsence(day, { nowIso: input.nowIso, graceMinutes: rules.noShowMinutes, tiedToShift: tied })
      );
    }
    absences.set(checklist.id, byOwner);
  }
  return absences;
}

/**
 * Everything needed to decide who does which list on a work date. Absences
 * are worked out only when asked, since ticking needs just owners and cover.
 */
export async function getChecklistDay(
  restaurantId: string,
  workDate: string,
  options: { nowIso?: string; withAbsences?: boolean; utcOffset?: string } = {}
): Promise<ChecklistDay & { coverRows: CoverRow[] }> {
  const [checklists, owners, coverRows] = await Promise.all([
    getChecklists(restaurantId),
    getChecklistOwners(restaurantId),
    getCoverRows(restaurantId, workDate)
  ]);
  const ownerIds = [...new Set([...owners.values()].flat())];
  const staffIds = [
    ...new Set([...ownerIds, ...coverRows.map((row) => row.covered_by_staff_id).filter((id): id is string => Boolean(id))])
  ];
  const staff = await getStaffRows(restaurantId, staffIds);
  const covers = new Map<string, ChecklistCover>(
    coverRows.map((row) => [row.checklist_id, { coveredBy: row.covered_by_staff_id, absentNote: row.absent_note }])
  );
  const absences =
    options.withAbsences && ownerIds.length > 0
      ? await getOwnerAbsences({
          restaurantId,
          workDate,
          nowIso: options.nowIso ?? new Date().toISOString(),
          checklists,
          owners,
          staff,
          utcOffset: options.utcOffset
        })
      : null;
  return {
    checklists,
    owners,
    covers,
    absences,
    names: new Map(staff.map((member) => [member.id, member.full_name])),
    coverRows
  };
}

/** Shift templates someone is rostered on for a work date. */
async function getRosteredTemplateIds(restaurantId: string, staffId: string, workDate: string): Promise<string[]> {
  const roster = await getRosterEntries(restaurantId, workDate, workDate, staffId);
  return roster
    .filter((entry) => entry.entry_kind === "shift" && entry.template_id)
    .map((entry) => entry.template_id as string);
}

/**
 * Which lists someone does on a work date. Pass withAbsences to also learn
 * which ownerless-today lists they could take.
 */
export async function getChecklistPlan(
  restaurantId: string,
  staffId: string,
  workDate: string,
  options: { nowIso?: string; withAbsences?: boolean } = {}
): Promise<{ plan: ChecklistPlan; day: ChecklistDay & { coverRows: CoverRow[] }; templateIds: string[] }> {
  const [day, templateIds] = await Promise.all([
    getChecklistDay(restaurantId, workDate),
    getRosteredTemplateIds(restaurantId, staffId, workDate)
  ]);
  let plan = planChecklists(day, { staffId, rosteredTemplateIds: templateIds });
  // Only work out absences when there is a list this person might take.
  if (options.withAbsences) {
    const applicable = checklistsForShift(day.checklists, templateIds);
    const maybeTakeable = applicable.some((checklist) => {
      const owners = day.owners.get(checklist.id) ?? [];
      return owners.length > 0 && !owners.includes(staffId) && !day.covers.get(checklist.id)?.coveredBy;
    });
    if (maybeTakeable) {
      const staff = await getStaffRows(restaurantId, [...new Set([...day.owners.values()].flat())]);
      day.absences = await getOwnerAbsences({
        restaurantId,
        workDate,
        nowIso: options.nowIso ?? new Date().toISOString(),
        checklists: day.checklists,
        owners: day.owners,
        staff
      });
      plan = planChecklists(day, { staffId, rosteredTemplateIds: templateIds });
    }
  }
  return { plan, day, templateIds };
}

type RunRow = { id: string; checklist_id: string | null; closed_at: string | null; overdue_alerted_at?: string | null };

async function getSessionRuns(restaurantId: string, sessionId: string) {
  const admin = requireAdmin();
  const { data, error } = await admin
    .from("staff_checklist_runs")
    .select("id,checklist_id,closed_at,overdue_alerted_at")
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
): Promise<SessionChecklists> {
  const [{ plan }, { runs, ticks }] = await Promise.all([
    getChecklistPlan(restaurantId, session.staff_id, session.work_date, { withAbsences: true }),
    getSessionRuns(restaurantId, session.id)
  ]);
  return {
    views: plan.mine.map(({ checklist, coveringFor }) => {
      const run = runs.find((candidate) => candidate.checklist_id === checklist.id);
      return { ...checklistView(checklist, (run && ticks.get(run.id)) || new Map()), coveringFor };
    }),
    takeable: plan.takeable.map(({ checklist, absentNote }) => ({
      id: checklist.id,
      name: checklist.name,
      moment: checklist.moment,
      absentNote,
      itemCount: checklist.items.length
    })),
    coveredByOthers: plan.coveredByOthers.map(({ checklist, coveredByName }) => ({
      id: checklist.id,
      name: checklist.name,
      coveredByName
    }))
  };
}

/** The run for this session and checklist, made if it isn't there yet. */
async function ensureRun(input: {
  restaurantId: string;
  staffId: string;
  sessionId: string;
  workDate: string;
  checklist: Pick<Checklist, "id" | "name">;
  covering?: boolean;
}): Promise<RunRow> {
  const admin = requireAdmin();
  const { error } = await admin.from("staff_checklist_runs").upsert(
    {
      restaurant_id: input.restaurantId,
      staff_id: input.staffId,
      session_id: input.sessionId,
      work_date: input.workDate,
      checklist_id: input.checklist.id,
      checklist_name: input.checklist.name,
      covering: Boolean(input.covering)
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
  const { plan } = await getChecklistPlan(input.restaurantId, input.staffId, input.session.work_date);
  const mine = plan.mine.find((candidate) => candidate.checklist.id === input.checklistId);
  const checklist = mine?.checklist;
  const item = checklist?.items.find((candidate) => candidate.id === input.itemId);
  if (!mine || !checklist || !item) return false;
  const run = await ensureRun({
    restaurantId: input.restaurantId,
    staffId: input.staffId,
    sessionId: input.session.id,
    workDate: input.session.work_date,
    checklist,
    covering: mine.covering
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
 * what was missed. Runs that were already closed are left alone. A
 * start-of-shift list made after `clockInAt` is recorded only if it was
 * started. Returns the outcomes it recorded.
 */
export async function closeChecklistRuns(input: {
  restaurantId: string;
  staffId: string;
  sessionId: string;
  workDate: string;
  clockInAt: string;
  skipReason: string | null;
  closedBy: "staff" | "manager";
  closedAt?: string;
}): Promise<ChecklistOutcome[]> {
  const admin = requireAdmin();
  const [{ plan, day }, { runs, ticks }] = await Promise.all([
    getChecklistPlan(input.restaurantId, input.staffId, input.workDate),
    getSessionRuns(input.restaurantId, input.sessionId)
  ]);
  const all = day.checklists;
  const checklists = plan.mine
    .map((entry) => entry.checklist)
    .filter((checklist) => countsForShift(checklist, input.clockInAt));
  const covering = new Set(plan.mine.filter((entry) => entry.covering).map((entry) => entry.checklist.id));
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
        checklist,
        covering: covering.has(checklist.id)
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

export type RunTick = { label: string; checkedAt: string };

/** Runs per query: at most 25 duties each, so a page stays under Supabase's 1,000-row cap. */
const TICK_RUN_CHUNK = 39;

/** Each run's ticks, oldest first: what was ticked and when. */
export async function getRunTicks(restaurantId: string, runIds: string[]): Promise<Map<string, RunTick[]>> {
  const ticks = new Map<string, RunTick[]>();
  const chunks: string[][] = [];
  for (let index = 0; index < runIds.length; index += TICK_RUN_CHUNK) chunks.push(runIds.slice(index, index + TICK_RUN_CHUNK));
  const admin = requireAdmin();
  const pages = await Promise.all(
    chunks.map((chunk) =>
      admin
        .from("staff_checklist_ticks")
        .select("run_id,label,checked_at")
        .eq("restaurant_id", restaurantId)
        .in("run_id", chunk)
        .order("checked_at", { ascending: true })
    )
  );
  for (const { data, error } of pages) {
    if (error) throw new Error("Checklist results could not be loaded.");
    for (const row of (data ?? []) as { run_id: string; label: string; checked_at: string }[]) {
      ticks.set(row.run_id, [...(ticks.get(row.run_id) ?? []), { label: row.label, checkedAt: row.checked_at }]);
    }
  }
  for (const list of ticks.values()) list.sort((a, b) => Date.parse(a.checkedAt) - Date.parse(b.checkedAt));
  return ticks;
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

export type TakeCoverResult =
  | { ok: true; checklistName: string; absentNote: string; groupWasTold: boolean }
  | { ok: false; reason: "not_available" | "taken"; takenByName?: string };

/**
 * "I'll do it today": the person takes a list none of whose owners is
 * working. The first tap wins; a later one learns who took it.
 */
export async function takeChecklistCover(input: {
  restaurantId: string;
  staffId: string;
  workDate: string;
  checklistId: string;
  nowIso?: string;
}): Promise<TakeCoverResult> {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const { plan, day } = await getChecklistPlan(input.restaurantId, input.staffId, input.workDate, {
    nowIso,
    withAbsences: true
  });
  const taken = (coveredBy: string | null | undefined): TakeCoverResult => ({
    ok: false,
    reason: "taken",
    takenByName: (coveredBy && day.names.get(coveredBy)) || undefined
  });
  const takeable = plan.takeable.find((entry) => entry.checklist.id === input.checklistId);
  if (!takeable) {
    const coveredBy = day.covers.get(input.checklistId)?.coveredBy;
    if (coveredBy === input.staffId) return { ok: false, reason: "not_available" };
    return coveredBy ? taken(coveredBy) : { ok: false, reason: "not_available" };
  }

  const admin = requireAdmin();
  const absentNote = takeable.absentNote.slice(0, 300);
  const { data: inserted, error } = await admin
    .from("staff_checklist_covers")
    .upsert(
      {
        restaurant_id: input.restaurantId,
        checklist_id: input.checklistId,
        work_date: input.workDate,
        absent_note: absentNote,
        covered_by_staff_id: input.staffId,
        covered_at: nowIso
      },
      { onConflict: "checklist_id,work_date", ignoreDuplicates: true }
    )
    .select("id");
  if (error) throw new Error("The checklist could not be taken.");
  let groupWasTold = false;
  if (!inserted || inserted.length === 0) {
    // A row exists already (the group was told): take it only if still free.
    const { data: updated, error: updateError } = await admin
      .from("staff_checklist_covers")
      .update({ covered_by_staff_id: input.staffId, covered_at: nowIso, absent_note: absentNote })
      .eq("restaurant_id", input.restaurantId)
      .eq("checklist_id", input.checklistId)
      .eq("work_date", input.workDate)
      .is("covered_by_staff_id", null)
      .select("id,alerted_at");
    if (updateError) throw new Error("The checklist could not be taken.");
    if (!updated || updated.length === 0) {
      const rows = await getCoverRows(input.restaurantId, input.workDate);
      const coveredBy = rows.find((row) => row.checklist_id === input.checklistId)?.covered_by_staff_id;
      if (coveredBy && !day.names.has(coveredBy)) {
        const [member] = await getStaffRows(input.restaurantId, [coveredBy]);
        if (member) day.names.set(member.id, member.full_name);
      }
      return taken(coveredBy);
    }
    groupWasTold = Boolean((updated[0] as { alerted_at: string | null }).alerted_at);
  }
  return { ok: true, checklistName: takeable.checklist.name, absentNote, groupWasTold };
}

export type OwnerCheckResult = { alerted: number; reminded: number; skipped?: string };

/**
 * For one restaurant (run by the periodic staff check): post to the alert
 * group about each list with owners none of whom is working today, once,
 * and remind once if nobody has taken it after a while. Only while someone
 * who could take it is clocked in. Claims the row before sending and
 * releases it if the send fails, so overlapping checks never double-post.
 */
export async function runChecklistOwnerCheck(restaurantId: string, nowIso: string): Promise<OwnerCheckResult> {
  const admin = getSupabaseAdmin();
  if (!admin) return { alerted: 0, reminded: 0, skipped: "database" };

  const [settings, rules] = await Promise.all([
    admin
      .from("staff_attendance_settings")
      .select("checklist_owner_alerts_enabled")
      .eq("restaurant_id", restaurantId)
      .maybeSingle(),
    getLateRules(restaurantId)
  ]);
  if (settings.error) throw new Error("Checklist settings could not be loaded.");
  const enabled = (settings.data as { checklist_owner_alerts_enabled?: boolean } | null)?.checklist_owner_alerts_enabled;
  if (enabled === false) return { alerted: 0, reminded: 0, skipped: "disabled" };
  const groupOnly = { alertPhones: [] as string[], alertGroupJid: rules.alertGroupJid };
  if (!(await staffAlertHasTargets(restaurantId, groupOnly))) return { alerted: 0, reminded: 0, skipped: "no_group" };

  const { localized, utcOffset } = await getRestaurantClock(restaurantId);
  const today = isoToLocal(nowIso, utcOffset).date;
  const day = await getChecklistDay(restaurantId, today, { nowIso, withAbsences: true, utcOffset });
  const now = Date.parse(nowIso);
  const reminderDue = (alertedAt: string) => now >= Date.parse(alertedAt) + CHECKLIST_COVER_REMINDER_MINUTES * 60_000;

  const candidates = day.checklists.filter((checklist) => {
    if (!checklist.active || checklist.items.length === 0) return false;
    if (!hasNoOwnerWorking(day, checklist.id)) return false;
    const row = day.coverRows.find((cover) => cover.checklist_id === checklist.id);
    if (!row) return true;
    if (row.covered_by_staff_id) return false;
    if (!row.alerted_at) return true;
    return !row.reminded_at && reminderDue(row.alerted_at);
  });
  if (candidates.length === 0) return { alerted: 0, reminded: 0 };

  // Someone has to be on shift to take it.
  const [{ data: open, error: openError }, roster] = await Promise.all([
    admin
      .from("staff_attendance_sessions")
      .select("staff_id")
      .eq("restaurant_id", restaurantId)
      .is("clock_out_at", null)
      .limit(500),
    getRosterEntries(restaurantId, today, today)
  ]);
  if (openError) throw new Error("Checklist check lookup failed.");
  const onShift = new Set(((open ?? []) as { staff_id: string }[]).map((row) => row.staff_id));
  const someoneCanTake = (checklist: Checklist) => {
    const owners = new Set(day.owners.get(checklist.id) ?? []);
    const people = [...onShift].filter((id) => !owners.has(id));
    if (checklist.shift_template_id === null) return people.length > 0;
    return people.some((id) =>
      roster.some(
        (entry) => entry.staff_id === id && entry.entry_kind === "shift" && entry.template_id === checklist.shift_template_id
      )
    );
  };

  const restaurantName = localized?.name ?? "Staff";
  let alerted = 0;
  let reminded = 0;
  for (const checklist of candidates) {
    if (!someoneCanTake(checklist)) continue;
    const note = absentNoteFor(day, checklist.id);
    const row = day.coverRows.find((cover) => cover.checklist_id === checklist.id);
    const reminder = Boolean(row?.alerted_at);

    let claimedId: string | null = null;
    if (!row) {
      const { data, error } = await admin
        .from("staff_checklist_covers")
        .upsert(
          { restaurant_id: restaurantId, checklist_id: checklist.id, work_date: today, absent_note: note, alerted_at: nowIso },
          { onConflict: "checklist_id,work_date", ignoreDuplicates: true }
        )
        .select("id");
      if (error) throw new Error("Checklist alert could not be recorded.");
      claimedId = (data?.[0] as { id: string } | undefined)?.id ?? null;
    } else {
      const { data, error } = await admin
        .from("staff_checklist_covers")
        .update(reminder ? { reminded_at: nowIso } : { alerted_at: nowIso, absent_note: note })
        .eq("id", row.id)
        .eq("restaurant_id", restaurantId)
        .is("covered_by_staff_id", null)
        .is(reminder ? "reminded_at" : "alerted_at", null)
        .select("id");
      if (error) throw new Error("Checklist alert could not be recorded.");
      claimedId = (data?.[0] as { id: string } | undefined)?.id ?? null;
    }
    if (!claimedId) continue;

    const result = await sendStaffAlert({
      restaurantId,
      rules: groupOnly,
      phoneCountryCode: localized?.phone_country_code,
      message: ownerMissingAlertMessage({ restaurantName, checklistName: checklist.name, absentNote: note, reminder }),
      team: {
        kind: "checklist_uncovered",
        title: `📋 Nobody is doing ${checklist.name} today`,
        restaurantName,
        dedupeKey: `checklist_uncovered:${checklist.id}:${today}:${reminder ? "reminder" : "first"}`
      }
    });
    if (!staffAlertNeedsRetry(result)) {
      if (reminder) reminded += 1;
      else alerted += 1;
      continue;
    }
    // Release the claim so the next check tries again.
    if (!row) {
      await admin
        .from("staff_checklist_covers")
        .delete()
        .eq("id", claimedId)
        .eq("restaurant_id", restaurantId)
        .is("covered_by_staff_id", null);
    } else {
      await admin
        .from("staff_checklist_covers")
        .update(reminder ? { reminded_at: null } : { alerted_at: null })
        .eq("id", claimedId)
        .eq("restaurant_id", restaurantId);
    }
  }
  return { alerted, reminded };
}

function absentNoteFor(day: ChecklistDay, checklistId: string): string {
  return absentNote(
    day.owners.get(checklistId) ?? [],
    day.absences?.get(checklistId) ?? new Map<string, OwnerAbsence | null>(),
    day.names
  ).slice(0, 300);
}
export type CoverRecord = {
  checklistId: string;
  workDate: string;
  absentNote: string | null;
  coveredByName: string | null;
  coveredAt: string | null;
  alertedAt: string | null;
};

/** Days a list had no owner working, since a date, newest first. */
export async function getRecentCovers(restaurantId: string, fromDate: string): Promise<CoverRecord[]> {
  const admin = requireAdmin();
  const { data, error } = await admin
    .from("staff_checklist_covers")
    .select("checklist_id,work_date,absent_note,covered_by_staff_id,covered_at,alerted_at")
    .eq("restaurant_id", restaurantId)
    .gte("work_date", fromDate)
    .order("work_date", { ascending: false })
    .limit(500);
  if (error) throw new Error("Checklist results could not be loaded.");
  const rows = (data ?? []) as {
    checklist_id: string;
    work_date: string;
    absent_note: string | null;
    covered_by_staff_id: string | null;
    covered_at: string | null;
    alerted_at: string | null;
  }[];
  const staff = await getStaffRows(restaurantId, [
    ...new Set(rows.map((row) => row.covered_by_staff_id).filter((id): id is string => Boolean(id)))
  ]);
  const names = new Map(staff.map((member) => [member.id, member.full_name]));
  return rows.map((row) => ({
    checklistId: row.checklist_id,
    workDate: row.work_date,
    absentNote: row.absent_note,
    coveredByName: row.covered_by_staff_id ? names.get(row.covered_by_staff_id) ?? "Former staff" : null,
    coveredAt: row.covered_at,
    alertedAt: row.alerted_at
  }));
}

export async function getChecklistOwnerAlertsEnabled(restaurantId: string): Promise<boolean> {
  const { data, error } = await requireAdmin()
    .from("staff_attendance_settings")
    .select("checklist_owner_alerts_enabled")
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (error) throw new Error("Checklist settings could not be loaded.");
  return (data as { checklist_owner_alerts_enabled?: boolean } | null)?.checklist_owner_alerts_enabled !== false;
}

/** Minutes after clock-in by which start-of-shift lists should be done; null = off. */
export async function getOpeningDeadlineMinutes(restaurantId: string): Promise<number | null> {
  const { data, error } = await requireAdmin()
    .from("staff_attendance_settings")
    .select("checklist_opening_deadline_minutes")
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (error) throw new Error("Checklist settings could not be loaded.");
  if (!data) return OPENING_DEADLINE_DEFAULT_MINUTES;
  const minutes = (data as { checklist_opening_deadline_minutes?: number | null }).checklist_opening_deadline_minutes;
  return typeof minutes === "number" && minutes > 0 ? minutes : null;
}

export type DeadlineCheckResult = { alerted: number; skipped?: string };

/** Open sessions older than this are left to the manager (forgotten clock-outs). */
const DEADLINE_LOOKBACK_HOURS = 16;

/**
 * For one restaurant (run by the periodic staff check): tell the alert group
 * and numbers when someone on shift hasn't finished a start-of-shift list by
 * the deadline after clocking in (or after taking the list for the day).
 * Once per list and shift. Lists made after they clocked in don't count.
 * Claims the run before sending and releases it if the send fails, so
 * overlapping checks never double-post.
 */
export async function runChecklistDeadlineCheck(restaurantId: string, nowIso: string): Promise<DeadlineCheckResult> {
  const admin = getSupabaseAdmin();
  if (!admin) return { alerted: 0, skipped: "database" };

  const minutes = await getOpeningDeadlineMinutes(restaurantId);
  if (minutes === null) return { alerted: 0, skipped: "disabled" };
  const checklists = await getChecklists(restaurantId);
  if (!checklists.some((checklist) => checklist.active && checklist.moment === "clock_in" && checklist.items.length > 0)) {
    return { alerted: 0, skipped: "no_lists" };
  }
  const rules = await getLateRules(restaurantId);
  if (!(await staffAlertHasTargets(restaurantId, rules))) return { alerted: 0, skipped: "no_targets" };

  const now = Date.parse(nowIso);
  const { data: open, error: openError } = await admin
    .from("staff_attendance_sessions")
    .select("id,staff_id,work_date,clock_in_at")
    .eq("restaurant_id", restaurantId)
    .is("clock_out_at", null)
    .lte("clock_in_at", new Date(now - minutes * 60_000).toISOString())
    .gte("clock_in_at", new Date(now - DEADLINE_LOOKBACK_HOURS * 3_600_000).toISOString())
    .limit(200);
  if (openError) throw new Error("Checklist deadline lookup failed.");
  const sessions = (open ?? []) as { id: string; staff_id: string; work_date: string; clock_in_at: string }[];
  if (sessions.length === 0) return { alerted: 0 };

  const [{ localized }, staff] = await Promise.all([
    getRestaurantClock(restaurantId),
    getStaffRows(restaurantId, [...new Set(sessions.map((session) => session.staff_id))])
  ]);
  const names = new Map(staff.map((member) => [member.id, member.full_name]));
  const restaurantName = localized?.name ?? "Staff";

  let alerted = 0;
  for (const session of sessions) {
    const [{ plan, day }, { runs, ticks }] = await Promise.all([
      getChecklistPlan(restaurantId, session.staff_id, session.work_date),
      getSessionRuns(restaurantId, session.id)
    ]);
    const due = plan.mine.filter(({ checklist }) => {
      if (checklist.moment !== "clock_in" || !countsForShift(checklist, session.clock_in_at)) return false;
      const cover = day.coverRows.find((row) => row.checklist_id === checklist.id);
      const coveredAt = cover?.covered_by_staff_id === session.staff_id ? cover.covered_at ?? null : null;
      return now >= openingDueAt({ clockInAt: session.clock_in_at, coveredAt, minutes });
    });

    const claimed: { runId: string; outcome: ChecklistOutcome }[] = [];
    for (const { checklist, covering } of due) {
      const existing = runs.find((run) => run.checklist_id === checklist.id);
      if (existing?.closed_at || existing?.overdue_alerted_at) continue;
      const outcome = checklistOutcome(checklist, (existing && ticks.get(existing.id)) || new Map());
      if (outcome.missed.length === 0) continue;
      const run =
        existing ??
        (await ensureRun({
          restaurantId,
          staffId: session.staff_id,
          sessionId: session.id,
          workDate: session.work_date,
          checklist,
          covering
        }));
      const { data, error } = await admin
        .from("staff_checklist_runs")
        .update({ overdue_alerted_at: nowIso })
        .eq("id", run.id)
        .eq("restaurant_id", restaurantId)
        .is("closed_at", null)
        .is("overdue_alerted_at", null)
        .select("id");
      if (error) throw new Error("Checklist alert could not be recorded.");
      if (data && data.length > 0) claimed.push({ runId: run.id, outcome });
    }
    if (claimed.length === 0) continue;

    const result = await sendStaffAlert({
      restaurantId,
      rules,
      phoneCountryCode: localized?.phone_country_code,
      message: openingOverdueMessage({
        restaurantName,
        staffName: names.get(session.staff_id) ?? "Someone",
        clockInTime: formatRestaurantTime(session.clock_in_at, localized),
        minutes,
        outcomes: claimed.map((entry) => entry.outcome)
      }),
      team: {
        kind: "checklist_overdue",
        title: `📋 ${names.get(session.staff_id) ?? "Someone"}'s opening checklist is overdue`,
        subjectStaffId: session.staff_id,
        restaurantName,
        dedupeKey: `checklist_overdue:${claimed
          .map((entry) => entry.runId)
          .sort()
          .join(",")}`
      }
    });
    if (!staffAlertNeedsRetry(result)) {
      alerted += 1;
      continue;
    }
    // Release the claims so the next check tries again.
    await admin
      .from("staff_checklist_runs")
      .update({ overdue_alerted_at: null })
      .eq("restaurant_id", restaurantId)
      .in(
        "id",
        claimed.map((entry) => entry.runId)
      );
  }
  return { alerted };
}

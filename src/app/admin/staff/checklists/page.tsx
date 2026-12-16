import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ChecklistAlertsForm, ChecklistEditForm, DeleteChecklistForm } from "@/components/admin/ChecklistForms";
import { formatRestaurantTime } from "@/lib/date-time";
import { STAFF_MANAGEMENT_ROLES } from "@/lib/staff";
import { getLateRules } from "@/lib/staff-attendance-data";
import {
  CHECKLIST_MOMENT_LABELS,
  TICK_BURST_MINUTES,
  runSummary,
  tickedAllAtOnce,
  type ChecklistMoment
} from "@/lib/staff-checklist";
import {
  getChecklistAlertsEnabled,
  getChecklistOwnerAlertsEnabled,
  getChecklistOwners,
  getChecklists,
  getOpeningDeadlineMinutes,
  getRecentCovers,
  getRecentRuns,
  getRunTicks
} from "@/lib/staff-checklist-data";
import { getStaffDirectory, staffToday } from "@/lib/staff-data";
import { hasAlertTargets } from "@/lib/staff-late";
import { getShiftTemplates } from "@/lib/staff-roster-data";
import { WEEKDAY_LABELS, addDays, isoWeekday, shortDate } from "@/lib/staff-roster";
import { requireRestaurantRole } from "@/lib/super-admin-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Staff checklists" };

const card = "mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm";
const RESULT_DAYS = 14;

export default async function StaffChecklistsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const [session, query] = await Promise.all([requireRestaurantRole([...STAFF_MANAGEMENT_ROLES], { area: "staff" }), searchParams]);
  const restaurant = session.restaurant;
  const today = staffToday(restaurant);
  const fromDate = addDays(today, -(RESULT_DAYS - 1));
  const [
    checklists,
    templates,
    runs,
    { staff },
    alertsEnabled,
    lateRules,
    owners,
    covers,
    ownerAlertsEnabled,
    openingDeadlineMinutes
  ] =
    await Promise.all([
      getChecklists(session.restaurantId),
      getShiftTemplates(session.restaurantId),
      getRecentRuns(session.restaurantId, fromDate),
      getStaffDirectory(session.restaurantId),
      getChecklistAlertsEnabled(session.restaurantId),
      getLateRules(session.restaurantId),
      getChecklistOwners(session.restaurantId),
      getRecentCovers(session.restaurantId, fromDate),
      getChecklistOwnerAlertsEnabled(session.restaurantId),
      getOpeningDeadlineMinutes(session.restaurantId)
    ]);
  const runTicks = await getRunTicks(
    session.restaurantId,
    runs.map((run) => run.id)
  );
  const ticksOf = (runId: string) => runTicks.get(runId) ?? [];
  // Closed shifts whose duties were all ticked within a couple of minutes: likely ticked from memory.
  const burstRuns = new Set(
    runs.filter((run) => run.closed_at && tickedAllAtOnce(ticksOf(run.id).map((tick) => tick.checkedAt))).map((run) => run.id)
  );
  const names = new Map(staff.map((member) => [member.id, member.full_name]));
  const checklistNames = new Map(checklists.map((checklist) => [checklist.id, checklist.name]));
  const currentStaff = staff
    .filter((member) => member.status !== "left")
    .map((member) => ({ id: member.id, name: member.full_name }));
  // Someone who left but still owns a list stays ticked until a manager unticks them.
  const staffFor = (ownerIds: string[]) => [
    ...currentStaff,
    ...ownerIds
      .filter((id) => !currentStaff.some((member) => member.id === id))
      .map((id) => ({ id, name: `${names.get(id) ?? "Former staff"} (left)` }))
  ];
  const ownerNames = (checklistId: string) =>
    (owners.get(checklistId) ?? []).map((id) => names.get(id) ?? "Former staff").join(", ");
  const uncovered = covers.filter((cover) => !cover.coveredByName);
  const templateNames = new Map(templates.map((template) => [template.id, template.name]));
  const onlyMissed = query.show !== "all";
  const missedRuns = runs.filter((run) => run.closed_at && (run.missed_items?.length ?? 0) > 0);
  const closedRuns = runs.filter((run) => run.closed_at);
  const needsLook = (run: (typeof runs)[number]) =>
    Boolean(run.closed_at && ((run.missed_items?.length ?? 0) > 0 || burstRuns.has(run.id)));
  const shownRuns = onlyMissed ? runs.filter(needsLook) : runs;
  const fullyDone = closedRuns.filter((run) => run.item_count !== null && run.done_count === run.item_count).length;
  // A restaurant with a closing list but no opening list is offered the opening one next.
  const hasMoment = (moment: ChecklistMoment) => checklists.some((checklist) => checklist.moment === moment);
  const nextMoment: ChecklistMoment = hasMoment("clock_out") && !hasMoment("clock_in") ? "clock_in" : "clock_out";
  const newHeading =
    checklists.length === 0
      ? "Add your first checklist"
      : nextMoment === "clock_in"
        ? "Add an opening checklist"
        : "Add another checklist";
  const dayLabel = (date: string) =>
    date === today ? "Today" : date === addDays(today, -1) ? "Yesterday" : `${WEEKDAY_LABELS[isoWeekday(date) - 1]} ${shortDate(date)}`;

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 pb-28 sm:px-6 lg:px-8">
      <Link className="focus-ring inline-flex items-center gap-1 rounded text-sm font-bold text-leaf" href="/admin/staff">
        <ArrowLeft size={16} /> Staff
      </Link>
      <h1 className="mt-2 text-3xl font-black">Checklists</h1>
      <p className="mt-2 max-w-3xl text-sm text-stone-600">
        Duties your team ticks on their staff page. Opening lists show right after they clock in (lights on, fridge
        temperatures checked, float counted); closing lists are for before they clock out (gas off, fridges closed,
        floor mopped). Each tick is saved with its time. Clocking out is never blocked: if something isn&apos;t done,
        they give a reason and you see it here.
      </p>

      <section aria-label="Checklist results" className={card}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-black">Last {RESULT_DAYS} days</h2>
          <Link
            className="text-sm font-bold text-leaf underline"
            href={onlyMissed ? "/admin/staff/checklists?show=all" : "/admin/staff/checklists"}
          >
            {onlyMissed ? "Show every shift" : "Only shifts needing a look"}
          </Link>
        </div>
        <p className="mt-1 text-sm text-stone-600">
          {closedRuns.length === 0
            ? "No clock-outs with a checklist yet."
            : `${fullyDone} of ${closedRuns.length} clock-outs had every duty done · ${missedRuns.length} with duties missed${
                burstRuns.size > 0
                  ? ` · ${burstRuns.size} with every duty ticked within ${TICK_BURST_MINUTES} min (likely ticked from memory, not as done)`
                  : ""
              }.`}
          {uncovered.length > 0
            ? ` ${uncovered.length} ${uncovered.length === 1 ? "time" : "times"} a list had nobody whose duty it was working and nobody took it${uncovered.some((cover) => cover.workDate === today) ? " (or not yet)" : ""}.`
            : ""}
        </p>
        {covers.length > 0 ? (
          <ul className="mt-3 grid gap-1">
            {covers.map((cover) => (
              <li
                className={`rounded-lg px-3 py-2 text-sm ${cover.coveredByName ? "bg-sky-50 text-sky-950" : "bg-rose-50 text-rose-900"}`}
                key={`${cover.checklistId}-${cover.workDate}`}
              >
                <span className="font-black">
                  {dayLabel(cover.workDate)} · {checklistNames.get(cover.checklistId) ?? "Deleted checklist"}:{" "}
                  {cover.coveredByName
                    ? `covered by ${cover.coveredByName}`
                    : cover.workDate === today
                      ? "not taken yet"
                      : "nobody took it"}
                </span>
                {cover.absentNote ? <span className="block text-xs">{cover.absentNote}</span> : null}
              </li>
            ))}
          </ul>
        ) : null}
        {shownRuns.length === 0 ? (
          closedRuns.length > 0 && onlyMissed ? (
            <p className="mt-3 text-sm font-semibold text-leaf">Nothing missed or ticked all at once. Well done, team.</p>
          ) : null
        ) : (
          <ul className="mt-3 divide-y divide-stone-100">
            {shownRuns.map((run) => {
              const missed = run.missed_items ?? [];
              const ticks = ticksOf(run.id);
              return (
                <li className="py-3 text-sm" key={run.id}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-black">
                      {names.get(run.staff_id) ?? "Former staff"} · {run.checklist_name}
                      {run.covering ? (
                        <span className="ml-2 rounded bg-sky-100 px-1.5 py-0.5 text-xs font-black text-sky-900">covering</span>
                      ) : null}
                      {burstRuns.has(run.id) ? (
                        <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-black text-amber-900">
                          ticked all at once
                        </span>
                      ) : null}
                    </p>
                    <p className={`font-black ${missed.length > 0 ? "text-rose-700" : run.closed_at ? "text-leaf" : "text-stone-500"}`}>
                      {runSummary(run)}
                    </p>
                  </div>
                  <p className="text-xs text-stone-500">
                    {dayLabel(run.work_date)}
                    {run.completed_at ? ` · all done by ${formatRestaurantTime(run.completed_at, restaurant)}` : ""}
                    {run.closed_at
                      ? ` · clocked out ${formatRestaurantTime(run.closed_at, restaurant)}${run.closed_by === "manager" ? " by a manager" : ""}`
                      : ""}
                  </p>
                  {ticks.length > 0 ? (
                    <details className="mt-1 text-xs text-stone-600">
                      <summary className="cursor-pointer font-semibold">
                        Tick times ({formatRestaurantTime(ticks[0].checkedAt, restaurant)}
                        {ticks.length > 1 ? ` to ${formatRestaurantTime(ticks[ticks.length - 1].checkedAt, restaurant)}` : ""})
                      </summary>
                      <ul className="mt-1 grid gap-0.5 pl-1">
                        {ticks.map((tick, index) => (
                          <li key={`${index}-${tick.checkedAt}`}>
                            <span className="font-bold tabular-nums">{formatRestaurantTime(tick.checkedAt, restaurant)}</span>{" "}
                            {tick.label}
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                  {missed.length > 0 ? (
                    <>
                      <p className="mt-1 text-rose-800">Not done: {missed.join(", ")}</p>
                      <p className="mt-1 text-stone-700">
                        {run.skip_reason ? (
                          <>Reason: &ldquo;{run.skip_reason}&rdquo;</>
                        ) : (
                          <span className="text-stone-500">
                            {run.closed_by === "manager" ? "Clocked out by a manager." : "No reason given."}
                          </span>
                        )}
                      </p>
                    </>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-label="Alerts" className={card}>
        <h2 className="text-lg font-black">Alerts</h2>
        <div className="mt-3">
          <ChecklistAlertsForm
            enabled={alertsEnabled}
            hasGroup={Boolean(lateRules.alertGroupJid)}
            hasTargets={hasAlertTargets(lateRules)}
            openingDeadlineMinutes={openingDeadlineMinutes}
            ownerAlertsEnabled={ownerAlertsEnabled}
          />
        </div>
      </section>

      {checklists.map((checklist) => (
        <section aria-label={checklist.name} className={card} key={checklist.id}>
          <div>
            <h2 className="text-lg font-black">{checklist.name}</h2>
            <p className={`mt-0.5 text-xs font-black ${checklist.active ? "text-leaf" : "text-stone-500"}`}>
              {checklist.active ? "On" : "Off"} · {CHECKLIST_MOMENT_LABELS[checklist.moment]} ·{" "}
              {checklist.shift_template_id
                ? `${templateNames.get(checklist.shift_template_id) ?? "One"} shift only`
                : "Every shift"}{" "}
              · {checklist.items.length} duties
            </p>
          </div>
          {ownerNames(checklist.id) ? (
            <p className="mt-1 text-sm font-semibold text-stone-700">Whose duty: {ownerNames(checklist.id)}</p>
          ) : null}
          <div className="mt-3">
            <ChecklistEditForm
              checklist={{
                id: checklist.id,
                name: checklist.name,
                moment: checklist.moment,
                shift_template_id: checklist.shift_template_id,
                active: checklist.active,
                items: checklist.items.map((item) => item.label),
                ownerIds: owners.get(checklist.id) ?? []
              }}
              staff={staffFor(owners.get(checklist.id) ?? [])}
              templates={templates}
            />
          </div>
          <div className="mt-4 border-t border-stone-100 pt-3">
            <DeleteChecklistForm checklistId={checklist.id} name={checklist.name} />
          </div>
        </section>
      ))}

      <section aria-label="New checklist" className={card}>
        <h2 className="text-lg font-black">{newHeading}</h2>
        <p className="mt-1 text-sm text-stone-600">
          Keep it short: 5 to 8 duties that really matter get done; long lists get ticked without looking.
          {templates.length === 0 ? " To show a list only to one shift, add shift times in the duty roster first." : ""}
        </p>
        <div className="mt-3">
          <ChecklistEditForm
            checklist={null}
            defaultMoment={nextMoment}
            key={nextMoment}
            staff={currentStaff}
            takenNames={checklists.map((checklist) => checklist.name)}
            templates={templates}
          />
        </div>
      </section>
    </main>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ChecklistAlertsForm, ChecklistEditForm, DeleteChecklistForm } from "@/components/admin/ChecklistForms";
import { formatRestaurantTime } from "@/lib/date-time";
import { STAFF_MANAGEMENT_ROLES } from "@/lib/staff";
import { getLateRules } from "@/lib/staff-attendance-data";
import { CHECKLIST_MOMENT_LABELS, runSummary, type ChecklistMoment } from "@/lib/staff-checklist";
import { getChecklistAlertsEnabled, getChecklists, getRecentRuns } from "@/lib/staff-checklist-data";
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
  const [session, query] = await Promise.all([requireRestaurantRole([...STAFF_MANAGEMENT_ROLES]), searchParams]);
  const restaurant = session.restaurant;
  const today = staffToday(restaurant);
  const [checklists, templates, runs, { staff }, alertsEnabled, lateRules] = await Promise.all([
    getChecklists(session.restaurantId),
    getShiftTemplates(session.restaurantId),
    getRecentRuns(session.restaurantId, addDays(today, -(RESULT_DAYS - 1))),
    getStaffDirectory(session.restaurantId),
    getChecklistAlertsEnabled(session.restaurantId),
    getLateRules(session.restaurantId)
  ]);
  const names = new Map(staff.map((member) => [member.id, member.full_name]));
  const templateNames = new Map(templates.map((template) => [template.id, template.name]));
  const onlyMissed = query.show !== "all";
  const missedRuns = runs.filter((run) => run.closed_at && (run.missed_items?.length ?? 0) > 0);
  const closedRuns = runs.filter((run) => run.closed_at);
  const shownRuns = onlyMissed ? missedRuns : runs;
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
            {onlyMissed ? "Show every shift" : "Only shifts with duties missed"}
          </Link>
        </div>
        <p className="mt-1 text-sm text-stone-600">
          {closedRuns.length === 0
            ? "No clock-outs with a checklist yet."
            : `${fullyDone} of ${closedRuns.length} clock-outs had every duty done · ${missedRuns.length} with duties missed.`}
        </p>
        {shownRuns.length === 0 ? (
          closedRuns.length > 0 && onlyMissed ? (
            <p className="mt-3 text-sm font-semibold text-leaf">Nothing missed. Well done, team.</p>
          ) : null
        ) : (
          <ul className="mt-3 divide-y divide-stone-100">
            {shownRuns.map((run) => {
              const missed = run.missed_items ?? [];
              return (
                <li className="py-3 text-sm" key={run.id}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-black">
                      {names.get(run.staff_id) ?? "Former staff"} · {run.checklist_name}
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
          <ChecklistAlertsForm enabled={alertsEnabled} hasTargets={hasAlertTargets(lateRules)} />
        </div>
      </section>

      {checklists.map((checklist) => (
        <section aria-label={checklist.name} className={card} key={checklist.id}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-black">{checklist.name}</h2>
            <p className={`text-xs font-black ${checklist.active ? "text-leaf" : "text-stone-500"}`}>
              {checklist.active ? "On" : "Off"} · {CHECKLIST_MOMENT_LABELS[checklist.moment]} ·{" "}
              {checklist.shift_template_id
                ? `${templateNames.get(checklist.shift_template_id) ?? "One"} shift only`
                : "Every shift"}{" "}
              · {checklist.items.length} duties
            </p>
          </div>
          <div className="mt-3">
            <ChecklistEditForm
              checklist={{
                id: checklist.id,
                name: checklist.name,
                moment: checklist.moment,
                shift_template_id: checklist.shift_template_id,
                active: checklist.active,
                items: checklist.items.map((item) => item.label)
              }}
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
          <ChecklistEditForm checklist={null} defaultMoment={nextMoment} key={nextMoment} templates={templates} />
        </div>
      </section>
    </main>
  );
}

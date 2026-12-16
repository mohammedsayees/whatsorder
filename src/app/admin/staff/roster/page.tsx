import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight, X } from "lucide-react";
import { deleteRosterEntryAction, deleteShiftTemplateAction } from "@/app/admin/staff/roster/actions";
import {
  PublishRosterForm,
  RosterCellEditor,
  ShiftRemindersForm,
  ShiftTemplateForm,
  WeekShortcutForms
} from "@/components/admin/RosterForms";
import { formatRestaurantShortDateTime } from "@/lib/date-time";
import { STAFF_MANAGEMENT_ROLES } from "@/lib/staff";
import { staffToday } from "@/lib/staff-data";
import {
  WEEKDAY_LABELS,
  WEEKLY_HOURS_LIMIT,
  addDays,
  formatDuration,
  formatShiftTimes,
  mondayOf,
  resolveWeekStart,
  shortDate,
  sortEntries,
  weekDates,
  weekRangeLabel,
  weeklyMinutesByStaff,
  worksOn
} from "@/lib/staff-roster";
import { getRosterWeek } from "@/lib/staff-roster-data";
import { getLateRules, getShiftReminderSettings } from "@/lib/staff-attendance-data";
import { DEFAULT_SHIFT_REMINDER_SETTINGS } from "@/lib/staff-shift-reminder";
import { LEAVE_TYPE_LABELS, approvedLeaveByDate } from "@/lib/staff-leave";
import { getApprovedLeave } from "@/lib/staff-leave-data";
import { requireRestaurantRole } from "@/lib/super-admin-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Duty roster" };

const navButton =
  "focus-ring inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm font-bold";

export default async function StaffRosterPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const [session, query] = await Promise.all([requireRestaurantRole([...STAFF_MANAGEMENT_ROLES], { area: "staff" }), searchParams]);
  const restaurant = session.restaurant;
  const today = staffToday(restaurant);
  const weekStart = resolveWeekStart(query.week, today);
  const dates = weekDates(weekStart);
  const [{ staff, entries, templates, publication }, leave, alertGroupName, reminders] = await Promise.all([
    getRosterWeek(session.restaurantId, weekStart),
    getApprovedLeave(session.restaurantId, weekStart, addDays(weekStart, 6)),
    getLateRules(session.restaurantId)
      .then((rules) => (rules.alertGroupJid ? rules.alertGroupName || "staff" : null))
      .catch(() => null),
    getShiftReminderSettings(session.restaurantId).catch(() => DEFAULT_SHIFT_REMINDER_SETTINGS)
  ]);
  const leaveByStaff = approvedLeaveByDate(leave, weekStart, addDays(weekStart, 6));
  const totals = weeklyMinutesByStaff(entries);
  const visibleStaff = staff.filter(
    (member) => member.status !== "left" || entries.some((entry) => entry.staff_id === member.id)
  );
  const thisWeek = mondayOf(today);

  const publishLabel = !publication
    ? "Publish & send to staff"
    : publication.changed_since_publish
      ? "Publish changes & resend"
      : "Resend to staff";

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 pb-28 sm:px-6 lg:px-8">
      <Link className="focus-ring inline-flex items-center gap-1 rounded text-sm font-bold text-leaf" href="/admin/staff">
        <ArrowLeft size={16} /> Staff
      </Link>
      <h1 className="mt-2 text-3xl font-black">Duty roster</h1>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Link className={navButton} href={`/admin/staff/roster?week=${addDays(weekStart, -7)}`}>
          <ChevronLeft size={16} /> Previous
        </Link>
        <p className="px-2 text-lg font-black">
          {weekRangeLabel(weekStart)}
          {weekStart === thisWeek ? <span className="ml-2 text-sm font-bold text-leaf">This week</span> : null}
        </p>
        <Link className={navButton} href={`/admin/staff/roster?week=${addDays(weekStart, 7)}`}>
          Next <ChevronRight size={16} />
        </Link>
        {weekStart !== thisWeek ? (
          <Link className="text-sm font-bold text-leaf underline" href="/admin/staff/roster">
            Back to this week
          </Link>
        ) : null}
      </div>

      <section className="mt-4 flex flex-col gap-4 rounded-lg border border-stone-200 bg-white p-4 shadow-sm lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p
            className={`text-sm font-black ${
              !publication ? "text-stone-500" : publication.changed_since_publish ? "text-amber-800" : "text-leaf"
            }`}
          >
            {!publication
              ? "Draft: staff can't see this week yet."
              : publication.changed_since_publish
                ? "Changed since it was published. Staff still see the old version."
                : `Published ${formatRestaurantShortDateTime(publication.published_at, restaurant)}. Staff can see it.`}
          </p>
          <div className="mt-3">
            <WeekShortcutForms weekStart={weekStart} />
          </div>
        </div>
        <PublishRosterForm groupName={alertGroupName} label={publishLabel} weekStart={weekStart} />
      </section>

      <section aria-label="Roster" className="mt-4 overflow-x-auto rounded-lg border border-stone-200 bg-white shadow-sm">
        {visibleStaff.length === 0 ? (
          <p className="p-5 text-sm text-stone-600">
            No staff employed this week. <Link className="font-bold text-leaf underline" href="/admin/staff">Add staff</Link> first.
          </p>
        ) : (
          <table className="w-full min-w-[60rem] table-fixed text-left text-sm">
            <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
              <tr>
                <th className="w-40 px-3 py-2">Staff</th>
                {dates.map((date, index) => (
                  <th className={`px-2 py-2 ${date === today ? "text-leaf" : ""}`} key={date}>
                    {WEEKDAY_LABELS[index]} {shortDate(date)}
                  </th>
                ))}
                <th className="w-24 px-3 py-2">Hours</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 align-top">
              {visibleStaff.map((member) => {
                const minutes = totals.get(member.id) ?? 0;
                const over = minutes > WEEKLY_HOURS_LIMIT * 60;
                return (
                  <tr key={member.id}>
                    <td className="px-3 py-2">
                      <Link className="font-black hover:underline" href={`/admin/staff/${member.id}`}>
                        {member.full_name}
                      </Link>
                      {member.job_title ? <p className="text-xs text-stone-500">{member.job_title}</p> : null}
                    </td>
                    {dates.map((date, index) => {
                      const day = sortEntries(
                        entries.filter((entry) => entry.staff_id === member.id && entry.work_date === date)
                      );
                      const employed = worksOn(member, date);
                      const leaveType = leaveByStaff.get(member.id)?.get(date);
                      return (
                        <td className={`px-1.5 py-2 ${date === today ? "bg-mint/40" : ""}`} key={date}>
                          {leaveType ? (
                            <p className="rounded-md bg-sky-50 px-2 py-1 text-xs font-bold text-sky-800">
                              {LEAVE_TYPE_LABELS[leaveType]}
                            </p>
                          ) : null}
                          <ul className="grid gap-1">
                            {day.map((entry) => (
                              <li
                                className={`flex items-start justify-between gap-1 rounded-md px-2 py-1 text-xs font-bold ${
                                  entry.entry_kind === "day_off" ? "bg-stone-100 text-stone-600" : "bg-mint text-leaf"
                                }`}
                                key={entry.id}
                                title={entry.note ?? undefined}
                              >
                                <span className="min-w-0">
                                  {entry.entry_kind === "day_off"
                                    ? "Day off"
                                    : formatShiftTimes(entry.start_time, entry.end_time)}
                                  {entry.note ? <span className="block truncate font-normal">{entry.note}</span> : null}
                                </span>
                                <form action={deleteRosterEntryAction}>
                                  <input name="entry_id" type="hidden" value={entry.id} />
                                  <button
                                    aria-label="Remove"
                                    className="focus-ring rounded text-stone-400 hover:text-rose-700"
                                    type="submit"
                                  >
                                    <X size={12} />
                                  </button>
                                </form>
                              </li>
                            ))}
                          </ul>
                          {employed && member.status !== "left" && !leaveType ? (
                            <div className="mt-1">
                              <RosterCellEditor
                                dayLabel={`${WEEKDAY_LABELS[index]} ${shortDate(date)}`}
                                staffId={member.id}
                                staffName={member.full_name}
                                templates={templates}
                                workDate={date}
                              />
                            </div>
                          ) : !employed ? (
                            <p className="text-center text-[11px] text-stone-300">–</p>
                          ) : null}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2">
                      <p className={`font-black ${over ? "text-rose-700" : ""}`}>{formatDuration(minutes)}</p>
                      {over ? <p className="text-[11px] font-bold text-rose-700">Over {WEEKLY_HOURS_LIMIT}h</p> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
      <p className="mt-2 text-xs text-stone-500">
        Hours exclude breaks. UAE law generally limits normal working time to {WEEKLY_HOURS_LIMIT} hours a week; extra hours
        count as overtime.
      </p>

      <section aria-label="Shift reminders" className="mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-black">Shift reminders</h2>
        <p className="mt-1 text-sm text-stone-600">
          {reminders.enabled
            ? `On: staff get a WhatsApp reminder ${reminders.minutes} minutes before each shift.`
            : "Off: staff aren't reminded before their shifts."}
        </p>
        <div className="mt-3">
          <ShiftRemindersForm enabled={reminders.enabled} minutes={reminders.minutes} />
        </div>
      </section>

      <section aria-label="Shift templates" className="mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-black">Saved shifts</h2>
        <p className="mt-1 text-sm text-stone-600">Save the shifts you use often so adding them to the roster is one tap.</p>
        {templates.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {templates.map((template) => (
              <li className="flex items-center gap-2 rounded-full bg-stone-100 py-1 pl-3 pr-1 text-sm font-bold" key={template.id}>
                {template.name} · {formatShiftTimes(template.start_time, template.end_time)}
                {template.break_minutes ? ` · ${template.break_minutes}m break` : ""}
                <form action={deleteShiftTemplateAction}>
                  <input name="template_id" type="hidden" value={template.id} />
                  <button aria-label={`Remove ${template.name}`} className="focus-ring rounded-full p-1 text-stone-500 hover:text-rose-700" type="submit">
                    <X size={14} />
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-4">
          <ShiftTemplateForm />
        </div>
      </section>
    </main>
  );
}

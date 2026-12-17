import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight, MapPin } from "lucide-react";
import {
  AddAttendanceForm,
  AttendanceSessionEditor,
  AutoClockOutForm,
  BreakSettingsForm,
  CafeLocationForm,
  ClockRequestDecisionForm,
  ClockOutNow,
  LateRulesForm,
  ManagerClockOutForm,
  type OpenSessionOption
} from "@/components/admin/AttendanceForms";
import { formatRestaurantShortDateTime, formatRestaurantTime } from "@/lib/date-time";
import { getRestaurantLocalization } from "@/lib/localization";
import { STAFF_MANAGEMENT_ROLES, canViewStaffSalaries, parseDateKey } from "@/lib/staff";
import {
  ATTENDANCE_GRACE_MINUTES,
  LOCATION_STATUS_LABELS,
  dayAttendance,
  isFlaggedLocation,
  isOverlongSession,
  isStaleOpenSession,
  isoToLocal,
  summarizeDays,
  toLocalInputValue,
  type AttendanceSession,
  type DayAttendance,
  type LocationStatus
} from "@/lib/staff-attendance";
import {
  getAttendanceSessions,
  getCafeLocation,
  getLateRules,
  getPendingClockRequests,
  getOpenSessions,
  getRecentCorrections
} from "@/lib/staff-attendance-data";
import { staffToday } from "@/lib/staff-data";
import {
  WEEKDAY_LABELS,
  addDays,
  formatDuration,
  formatShiftTimes,
  mondayOf,
  shortDate,
  sortEntries,
  weekDates,
  weekRangeLabel,
  worksOn
} from "@/lib/staff-roster";
import { getRosterEntries, getRosterStaff } from "@/lib/staff-roster-data";
import { approvedLeaveByDate } from "@/lib/staff-leave";
import { getApprovedLeave } from "@/lib/staff-leave-data";
import { describeDeductionRule, firstShiftWindow } from "@/lib/staff-late";
import { BREAK_ALERT_MODE_LABELS, breakMinutesBySession, overrunMinutes, type StaffBreak } from "@/lib/staff-breaks";
import { getBreakSettings, getBreaksForSessions } from "@/lib/staff-breaks-data";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getAutoClockOutHours, runAutoClockOut } from "@/lib/staff-auto-clock-out";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Attendance" };

const navButton =
  "focus-ring inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm font-bold";
// Day/Week toggle: the selected one must not also carry bg-white, or the CSS order hides its label.
const toggleButton = (selected: boolean) =>
  `focus-ring inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-sm font-bold ${
    selected ? "border-stone-900 bg-stone-900 text-white" : "border-stone-200 bg-white"
  }`;
const cardClass = "mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm";

const STATUS_BADGE: Record<DayAttendance["status"], { label: string; tone: string } | null> = {
  present: { label: "Present", tone: "bg-emerald-50 text-emerald-800" },
  working: { label: "Working now", tone: "bg-mint text-leaf" },
  absent: { label: "Absent", tone: "bg-rose-50 text-rose-700" },
  upcoming: { label: "Shift later", tone: "bg-stone-100 text-stone-600" },
  day_off: { label: "Day off", tone: "bg-stone-100 text-stone-600" },
  on_leave: { label: "On leave", tone: "bg-sky-50 text-sky-800" },
  not_rostered: { label: "Not on roster", tone: "bg-amber-100 text-amber-900" },
  none: null
};

const CORRECTION_LABELS = {
  added: "Added",
  edited: "Changed",
  clocked_out: "Clocked out",
  removed: "Removed"
} as const;

function LocationBadge({ status, distance }: { status: LocationStatus | null; distance: number | null }) {
  if (!status || !isFlaggedLocation(status)) return null;
  return (
    <span className="ml-1 inline-flex items-center gap-0.5 rounded bg-amber-100 px-1 text-[11px] font-bold text-amber-900">
      <MapPin size={10} />
      {LOCATION_STATUS_LABELS[status]}
      {distance !== null ? ` · ${distance} m` : ""}
    </span>
  );
}

export default async function StaffAttendancePage({
  searchParams
}: {
  searchParams: Promise<{ date?: string; view?: string }>;
}) {
  const [session, query] = await Promise.all([requireRestaurantRole([...STAFF_MANAGEMENT_ROLES], { area: "staff" }), searchParams]);
  const restaurant = session.restaurant;
  const { utcOffset } = getRestaurantLocalization(restaurant);
  const today = staffToday(restaurant);
  const date = parseDateKey(query.date) ?? today;
  const weekView = query.view === "week";
  const weekStart = mondayOf(date);
  const from = weekView ? weekStart : date;
  const to = weekView ? addDays(weekStart, 6) : date;
  const nowIso = new Date().toISOString();

  // Close shifts left open past the auto clock-out time before showing the day. Never blocks the page.
  await runAutoClockOut(session.restaurantId, nowIso).catch(() => null);

  const statsFrom = addDays(today, -13);
  const [staff, entries, sessions, openSessions, cafeInfo, corrections, leave, lateRules, clockRequests, recentSessions] =
    await Promise.all([
    getRosterStaff(session.restaurantId, weekStart),
    getRosterEntries(session.restaurantId, from, to),
    getAttendanceSessions(session.restaurantId, from, to),
    getOpenSessions(session.restaurantId),
    getCafeLocation(session.restaurantId),
    getRecentCorrections(session.restaurantId),
    getApprovedLeave(session.restaurantId, from, to),
    getLateRules(session.restaurantId),
    getPendingClockRequests(session.restaurantId),
    getAttendanceSessions(session.restaurantId, statsFrom, today)
  ]);
  const [breaks, breakSettings, autoClockOutHours] = await Promise.all([
    getBreaksForSessions(session.restaurantId, [...sessions, ...openSessions].map((s) => s.id)),
    getBreakSettings(session.restaurantId),
    getAutoClockOutHours(session.restaurantId)
  ]);
  const breakTotals = breakMinutesBySession(breaks, nowIso);
  const openBreakBySession = new Map<string, StaffBreak>(
    breaks.filter((item) => !item.ended_at).map((item) => [item.session_id, item])
  );
  const breakLabel = (sessionId: string) => {
    const totals = breakTotals.get(sessionId);
    if (!totals) return null;
    const parts = [
      totals.break ? `Breaks ${formatDuration(totals.break)}` : null,
      totals.errand ? `Errands ${formatDuration(totals.errand)}` : null,
      totals.delivery ? `Deliveries ${formatDuration(totals.delivery)}` : null
    ].filter(Boolean);
    return parts.length ? parts.join(" · ") : "Break under 1m";
  };
  const staffPunches = recentSessions.flatMap((s) => [
    s.in_source === "staff_link" ? s.in_location_status : null,
    s.out_source === "staff_link" ? s.out_location_status : null
  ]).filter((status): status is NonNullable<typeof status> => status !== null);
  const punchStats = {
    total: staffPunches.length,
    inside: staffPunches.filter((status) => status === "inside").length,
    noLocation: staffPunches.filter((status) => status === "unavailable").length,
    away: staffPunches.filter((status) => status === "outside" || status === "low_accuracy").length
  };
  const leaveByStaff = approvedLeaveByDate(leave, from, to);
  const names = new Map(staff.map((member) => [member.id, member.full_name]));
  const dates = weekView ? weekDates(weekStart) : [date];
  const relevant = staff.filter(
    (member) =>
      dates.some((day) => worksOn(member, day)) &&
      (member.status !== "left" || sessions.some((s) => s.staff_id === member.id))
  );
  const dayFor = (staffId: string, day: string) =>
    dayAttendance({
      date: day,
      entries: entries.filter((entry) => entry.staff_id === staffId && entry.work_date === day),
      sessions: sessions.filter((s) => s.staff_id === staffId && s.work_date === day),
      nowIso,
      utcOffset,
      leaveType: leaveByStaff.get(staffId)?.get(day) ?? null
    });
  const time = (iso: string) => formatRestaurantTime(iso, restaurant);
  const step = weekView ? 7 : 1;
  const link = (target: string, view = weekView) =>
    `/admin/staff/attendance?date=${target}${view ? "&view=week" : ""}`;
  const workingNow = openSessions.filter((s) => !isStaleOpenSession(s, nowIso));
  const forgotten = openSessions.filter((s) => isStaleOpenSession(s, nowIso));
  // Roster for the days people forgot to clock out, to suggest their shift end as the clock-out time.
  const forgottenDates = forgotten.map((s) => s.work_date).sort();
  const forgottenEntries = forgottenDates.length
    ? await getRosterEntries(session.restaurantId, forgottenDates[0], forgottenDates[forgottenDates.length - 1]).catch(() => [])
    : [];
  const suggestedClockOutFor = (s: AttendanceSession) => {
    const window = firstShiftWindow(
      s.work_date,
      forgottenEntries.filter((entry) => entry.staff_id === s.staff_id && entry.work_date === s.work_date),
      utcOffset
    );
    const shiftEnd = window ? Date.parse(window.endIso) : NaN;
    const now = Date.parse(nowIso);
    // Shift end when it is after the clock-in; otherwise 8 hours after clock-in (never in the future).
    const guess = shiftEnd > Date.parse(s.clock_in_at) ? shiftEnd : Date.parse(s.clock_in_at) + 8 * 3_600_000;
    return toLocalInputValue(new Date(Math.min(guess, now)).toISOString(), utcOffset);
  };
  const clockOutOption = (s: AttendanceSession, stale: boolean): OpenSessionOption => ({
    sessionId: s.id,
    label: `${names.get(s.staff_id) ?? "Staff"} (${shortDate(s.work_date)}, in ${time(s.clock_in_at)})`,
    clockIn: toLocalInputValue(s.clock_in_at, utcOffset),
    suggestedClockOut: stale ? suggestedClockOutFor(s) : toLocalInputValue(nowIso, utcOffset)
  });

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 pb-28 sm:px-6 lg:px-8">
      <Link className="focus-ring inline-flex items-center gap-1 rounded text-sm font-bold text-leaf" href="/admin/staff">
        <ArrowLeft size={16} /> Staff
      </Link>
      <h1 className="mt-2 text-3xl font-black">Attendance</h1>

      {!cafeInfo.cafe ? (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-900">
          Set the cafe location below so clock-ins can be checked against it. Until then punches are recorded without a
          location check.
        </p>
      ) : null}

      {clockRequests.length > 0 ? (
        <section aria-label="Clock requests" className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-5 shadow-sm">
          <h2 className="text-lg font-black">Asked to be clocked in or out ({clockRequests.length})</h2>
          <p className="mt-1 text-sm text-stone-700">
            Their phone wasn&apos;t at the cafe (or didn&apos;t share a location). Approving records the punch at the time
            they asked.
          </p>
          <ul className="mt-3 divide-y divide-amber-200">
            {clockRequests.map((request) => (
              <li className="flex flex-wrap items-center justify-between gap-3 py-3" key={request.id}>
                <div className="text-sm">
                  <p className="font-black">
                    {names.get(request.staff_id) ?? "Staff"} · clock {request.intent} at {time(request.requested_at)}
                    {isoToLocal(request.requested_at, utcOffset).date !== today
                      ? ` (${shortDate(isoToLocal(request.requested_at, utcOffset).date)})`
                      : ""}
                  </p>
                  <p className="text-stone-700">
                    <LocationBadge distance={request.distance_m} status={request.location_status} />
                    {request.note ? <span className="ml-1">“{request.note}”</span> : null}
                  </p>
                </div>
                <ClockRequestDecisionForm requestId={request.id} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label="Clocked in now" className={cardClass}>
        <h2 className="text-lg font-black">Clocked in now ({workingNow.length})</h2>
        {workingNow.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">Nobody is clocked in.</p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-2">
            {workingNow.map((s) => {
              const away = openBreakBySession.get(s.id);
              const over = away ? overrunMinutes(away, nowIso) : 0;
              return (
                <li
                  className={`rounded-xl px-3 py-2 text-sm font-bold ${
                    away ? (over > 0 ? "bg-rose-50 text-rose-700" : "bg-amber-100 text-amber-900") : "bg-mint text-leaf"
                  }`}
                  key={s.id}
                >
                  {names.get(s.staff_id) ?? "Staff"} · since {time(s.clock_in_at)}
                  <LocationBadge distance={s.in_distance_m} status={s.in_location_status} />
                  {away ? (
                    <span>
                      {" · "}
                      {away.kind === "break"
                        ? "on break"
                        : `${away.kind === "errand" ? "errand" : "out for delivery"}${away.reason ? `: ${away.reason}` : ""}`}{" "}
                      since{" "}
                      {time(away.started_at)}
                      {over > 0 ? ` (${over} min over)` : ""}
                    </span>
                  ) : null}
                  <ClockOutNow sessionId={s.id} name={names.get(s.staff_id) ?? "staff member"} />
                </li>
              );
            })}
          </ul>
        )}
        {forgotten.length > 0 ? (
          <p className="mt-3 text-sm font-bold text-rose-700">
            Forgot to clock out:{" "}
            {forgotten.map((s, index) => (
              <span key={s.id}>
                {index ? ", " : ""}
                <Link className="underline" href={link(s.work_date, false)}>
                  {names.get(s.staff_id) ?? "Staff"} ({shortDate(s.work_date)})
                </Link>
              </span>
            ))}
          </p>
        ) : null}
        {forgotten.length > 0 ? (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-4">
            <h3 className="text-sm font-black text-rose-800">Clock them out</h3>
            <p className="mb-3 mt-1 text-xs font-semibold text-stone-700">
              Set when they actually left. The suggested time is their rostered shift end.
            </p>
            <ManagerClockOutForm sessions={forgotten.map((s) => clockOutOption(s, true))} />
          </div>
        ) : null}
        {workingNow.length > 0 ? (
          <details className="mt-3">
            <summary className="focus-ring cursor-pointer rounded text-sm font-bold text-leaf underline">
              Someone left without clocking out?
            </summary>
            <div className="mt-3 rounded-lg border border-stone-200 bg-stone-50 p-4">
              <ManagerClockOutForm sessions={workingNow.map((s) => clockOutOption(s, false))} />
            </div>
          </details>
        ) : null}
      </section>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <Link className={navButton} href={link(addDays(date, -step))}>
          <ChevronLeft size={16} /> Previous
        </Link>
        <p className="px-2 text-lg font-black">
          {weekView ? weekRangeLabel(weekStart) : `${WEEKDAY_LABELS[(new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7]} ${shortDate(date)}`}
          {!weekView && date === today ? <span className="ml-2 text-sm font-bold text-leaf">Today</span> : null}
        </p>
        <Link className={navButton} href={link(addDays(date, step))}>
          Next <ChevronRight size={16} />
        </Link>
        <span className="mx-2 h-6 w-px bg-stone-200" />
        <Link className={toggleButton(!weekView)} href={link(date, false)}>
          Day
        </Link>
        <Link className={toggleButton(weekView)} href={link(date, true)}>
          Week
        </Link>
        {date !== today ? (
          <Link className="text-sm font-bold text-leaf underline" href={link(today)}>
            Today
          </Link>
        ) : null}
      </div>

      {weekView ? (
        <section aria-label="Week summary" className="mt-4 overflow-x-auto rounded-lg border border-stone-200 bg-white shadow-sm">
          <table className="w-full min-w-[52rem] text-left text-sm">
            <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-3 py-2">Staff</th>
                <th className="px-3 py-2">Days worked</th>
                <th className="px-3 py-2">Worked</th>
                <th className="px-3 py-2">Rostered</th>
                <th className="px-3 py-2">Late</th>
                <th className="px-3 py-2">Left early</th>
                <th className="px-3 py-2">Absent</th>
                <th className="px-3 py-2">Leave</th>
                <th className="px-3 py-2">To check</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {relevant.map((member) => {
                const summary = summarizeDays(dates.map((day) => dayFor(member.id, day)));
                const overlong = sessions.filter(
                  (s) => s.staff_id === member.id && dates.includes(s.work_date) && isOverlongSession(s)
                ).length;
                const toCheck = summary.flaggedPunches + summary.missingClockOuts + overlong;
                return (
                  <tr key={member.id}>
                    <td className="px-3 py-2 font-black">{member.full_name}</td>
                    <td className="px-3 py-2">{summary.daysWorked}</td>
                    <td className="px-3 py-2 font-bold">{formatDuration(summary.workedMinutes)}</td>
                    <td className="px-3 py-2">{formatDuration(summary.rosteredMinutes)}</td>
                    <td className={`px-3 py-2 ${summary.lateDays ? "font-bold text-amber-800" : ""}`}>
                      {summary.lateDays ? `${summary.lateDays}× (${formatDuration(summary.lateMinutes)})` : "–"}
                    </td>
                    <td className={`px-3 py-2 ${summary.earlyLeaves ? "font-bold text-amber-800" : ""}`}>
                      {summary.earlyLeaves || "–"}
                    </td>
                    <td className={`px-3 py-2 ${summary.absences ? "font-bold text-rose-700" : ""}`}>{summary.absences || "–"}</td>
                    <td className="px-3 py-2">{summary.leaveDays || "–"}</td>
                    <td className={`px-3 py-2 ${toCheck ? "font-bold text-amber-800" : ""}`}>{toCheck || "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="px-3 py-2 text-xs text-stone-500">
            Worked time is clock-in to clock-out; rostered time excludes breaks. Late and early count beyond a 5-minute grace.
          </p>
        </section>
      ) : (
        <section aria-label="Day attendance" className="mt-4 overflow-x-auto rounded-lg border border-stone-200 bg-white shadow-sm">
          <table className="w-full min-w-[52rem] text-left text-sm">
            <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-3 py-2">Staff</th>
                <th className="px-3 py-2">Roster</th>
                <th className="px-3 py-2">Clocked</th>
                <th className="px-3 py-2">Worked</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 align-top">
              {relevant.map((member) => {
                const dayEntries = sortEntries(entries.filter((e) => e.staff_id === member.id && e.work_date === date));
                const daySessions = sessions.filter((s) => s.staff_id === member.id && s.work_date === date);
                const day = dayFor(member.id, date);
                const badge = STATUS_BADGE[day.status];
                return (
                  <tr key={member.id}>
                    <td className="px-3 py-2 font-black">{member.full_name}</td>
                    <td className="px-3 py-2 text-stone-600">
                      {dayEntries.length === 0
                        ? "–"
                        : dayEntries
                            .map((e) => (e.entry_kind === "day_off" ? "Day off" : formatShiftTimes(e.start_time, e.end_time)))
                            .join(" & ")}
                    </td>
                    <td className="px-3 py-2">
                      {daySessions.length === 0 ? (
                        <span className="text-stone-400">–</span>
                      ) : (
                        <ul className="grid gap-2">
                          {daySessions.map((s: AttendanceSession) => (
                            <li key={s.id}>
                              <span className="font-bold">{time(s.clock_in_at)}</span>
                              <LocationBadge distance={s.in_distance_m} status={s.in_location_status} />
                              {" – "}
                              {s.clock_out_at ? (
                                <>
                                  <span className="font-bold">{time(s.clock_out_at)}</span>
                                  <LocationBadge distance={s.out_distance_m} status={s.out_location_status} />
                                  {isOverlongSession(s) ? (
                                    <span className="ml-1 rounded bg-rose-50 px-1 text-[11px] font-bold text-rose-700">
                                      Clocked out {shortDate(isoToLocal(s.clock_out_at, utcOffset).date)} · forgot to clock out? Use Fix
                                    </span>
                                  ) : null}
                                </>
                              ) : isStaleOpenSession(s, nowIso) ? (
                                <span className="font-bold text-rose-700">no clock-out</span>
                              ) : (
                                <span className="font-bold text-leaf">now</span>
                              )}
                              {s.out_source === "auto" ? (
                                <span className="ml-1 rounded bg-amber-100 px-1 text-[11px] font-bold text-amber-900">
                                  Auto clock-out at shift end · use Fix if they stayed later
                                </span>
                              ) : s.in_source === "manager" || s.out_source === "manager" ? (
                                <span className="ml-1 text-[11px] text-stone-500">(entered by manager)</span>
                              ) : null}
                              {breakLabel(s.id) ? (
                                <span className="ml-1 text-[11px] font-bold text-stone-600">{breakLabel(s.id)}</span>
                              ) : null}
                              <AttendanceSessionEditor
                                clockIn={toLocalInputValue(s.clock_in_at, utcOffset)}
                                clockOut={toLocalInputValue(s.clock_out_at, utcOffset)}
                                sessionId={s.id}
                                suggestedClockOut={s.clock_out_at ? "" : toLocalInputValue(nowIso, utcOffset)}
                              />
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="px-3 py-2 font-bold">{day.workedMinutes ? formatDuration(day.workedMinutes) : "–"}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        {badge ? <span className={`rounded-full px-2 py-0.5 text-xs font-black ${badge.tone}`}>{badge.label}</span> : null}
                        {day.lateMinutes ? (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-black text-amber-900">
                            Late {formatDuration(day.lateMinutes)}
                          </span>
                        ) : null}
                        {day.earlyLeaveMinutes ? (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-black text-amber-900">
                            Left {formatDuration(day.earlyLeaveMinutes)} early
                          </span>
                        ) : null}
                        {daySessions.some(isOverlongSession) ? (
                          <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-black text-rose-700">Shift too long</span>
                        ) : null}
                        {day.missingClockOut ? (
                          <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-black text-rose-700">Missing clock-out</span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      <section aria-label="Add attendance" className={cardClass}>
        <h2 className="text-lg font-black">Add missed attendance</h2>
        <p className="mt-1 text-sm text-stone-600">For someone who forgot to clock in or couldn&apos;t use their phone.</p>
        <div className="mt-4">
          <AddAttendanceForm
            defaultDate={date}
            staff={relevant.filter((m) => m.status !== "left").map((m) => ({ id: m.id, full_name: m.full_name }))}
          />
        </div>
      </section>

      <section aria-label="Cafe location" className={cardClass}>
        <h2 className="text-lg font-black">Cafe location</h2>
        <p className="mt-1 text-sm text-stone-600">
          {cafeInfo.mode === "require"
            ? "Staff can only clock in or out within the radius of this point; otherwise they ask a manager to approve the punch."
            : "Clock-ins further than the radius from this point are flagged above (not blocked)."}{" "}
          {cafeInfo.source === "restaurant"
            ? "Currently using the restaurant's address pin; set a point here to override it."
            : cafeInfo.source === "custom"
              ? "Using the point set here."
              : null}
        </p>
        {punchStats.total > 0 ? (
          <p className="mt-2 text-sm font-bold text-stone-700">
            Last 14 days: {punchStats.inside} of {punchStats.total} staff punches at the cafe
            {punchStats.noLocation ? `, ${punchStats.noLocation} without a location` : ""}
            {punchStats.away ? `, ${punchStats.away} away or unclear` : ""}.
            {cafeInfo.mode === "flag" && punchStats.noLocation > 0
              ? " Before requiring the cafe, ask staff to open their link in Chrome or Safari (not inside WhatsApp) and allow location."
              : ""}
          </p>
        ) : null}
        <div className="mt-4">
          <CafeLocationForm
            latitude={cafeInfo.custom?.latitude ?? null}
            longitude={cafeInfo.custom?.longitude ?? null}
            mode={cafeInfo.mode}
            radiusM={cafeInfo.radiusM}
          />
        </div>
      </section>

      <section aria-label="Late rules" className={cardClass} id="late-rules">
        <h2 className="text-lg font-black">Late &amp; no-show rules</h2>
        <p className="mt-1 text-sm text-stone-600">
          Staff see a warning on their phone when they clock in more than {ATTENDANCE_GRACE_MINUTES} minutes after their
          first shift starts.{" "}
          {lateRules.deductionEnabled
            ? `Payroll deducts ${describeDeductionRule(lateRules)}.`
            : "Payroll deduction for late arrivals is off."}{" "}
          {lateRules.noShowEnabled
            ? `Managers are alerted when someone hasn't clocked in ${lateRules.noShowMinutes} minutes after their shift starts, and the group is reminded when someone hasn't clocked out an hour after it ends.`
            : "No-show and missed clock-out alerts are off."}{" "}
          {lateRules.punchAlertsEnabled && lateRules.alertGroupJid
            ? `Every clock-in and clock-out is posted to ${lateRules.alertGroupName ?? "the WhatsApp group"}.`
            : ""}
        </p>
        {canViewStaffSalaries(session.role) ? (
          <div className="mt-4">
            <LateRulesForm rules={lateRules} staffOnly={restaurant.staff_only} />
          </div>
        ) : (
          <p className="mt-2 text-xs font-bold text-stone-500">Only the owner can change these rules.</p>
        )}
      </section>

      <section aria-label="Automatic clock-out" className={cardClass} id="auto-clock-out">
        <h2 className="text-lg font-black">Automatic clock-out</h2>
        <p className="mt-1 text-sm text-stone-600">
          {autoClockOutHours
            ? `If someone is still clocked in ${autoClockOutHours} hours after their rostered shift ends (or when their next shift starts, if sooner), they're clocked out at the shift end, so forgetting never adds paid hours. Managers and the group are told, and the day shows "Auto clock-out". Use Fix if they really stayed later. Shifts with no roster are never clocked out automatically.`
            : "Off. Shifts stay open until someone clocks out or a manager uses Fix."}
        </p>
        {canViewStaffSalaries(session.role) ? (
          <div className="mt-4">
            <AutoClockOutForm hours={autoClockOutHours} />
          </div>
        ) : (
          <p className="mt-2 text-xs font-bold text-stone-500">Only the owner can change this.</p>
        )}
      </section>

      <section aria-label="Breaks" className={cardClass} id="breaks">
        <h2 className="text-lg font-black">Breaks, errands &amp; deliveries</h2>
        <p className="mt-1 text-sm text-stone-600">
          Staff tap “Start break”, “Out on errand” or “Out for delivery” on their link and “I&apos;m back” when they return. Breaks are paid:
          worked time still runs from clock-in to clock-out. Clocking out ends any open break. Group sees:{" "}
          {BREAK_ALERT_MODE_LABELS[breakSettings.alertsMode].toLowerCase()}.
        </p>
        {canViewStaffSalaries(session.role) ? (
          <div className="mt-4">
            <BreakSettingsForm hasGroup={Boolean(lateRules.alertGroupJid)} settings={breakSettings} />
          </div>
        ) : (
          <p className="mt-2 text-xs font-bold text-stone-500">Only the owner can change these settings.</p>
        )}
      </section>

      <section aria-label="Recent changes" className={cardClass}>
        <h2 className="text-lg font-black">Recent changes by managers</h2>
        {corrections.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">No changes yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-stone-100 text-sm">
            {corrections.map((c) => (
              <li className="py-2" key={c.id}>
                <p className="font-bold">
                  {CORRECTION_LABELS[c.action]} · {names.get(c.staff_id) ?? "Staff"}
                  <span className="ml-2 text-xs font-normal text-stone-500">
                    {formatRestaurantShortDateTime(c.created_at, restaurant)}
                  </span>
                </p>
                <p className="text-xs text-stone-600">
                  {c.old_clock_in_at
                    ? `Was ${time(c.old_clock_in_at)}–${c.old_clock_out_at ? time(c.old_clock_out_at) : "open"}`
                    : null}
                  {c.old_clock_in_at && c.new_clock_in_at ? " → " : null}
                  {c.new_clock_in_at
                    ? `${time(c.new_clock_in_at)}–${c.new_clock_out_at ? time(c.new_clock_out_at) : "open"}`
                    : null}
                  {" · "}
                  {c.reason}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

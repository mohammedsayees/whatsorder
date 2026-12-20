import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import Link from "next/link";
import { BellRing, Banknote, CalendarDays, FileText, MessageSquareText, Plane, ReceiptText } from "lucide-react";
import { cancelAdvanceRequestAction } from "@/app/staff/[token]/advance-actions";
import { cancelLeaveRequestAction } from "@/app/staff/[token]/leave-actions";
import { AdvanceRequestForm } from "@/components/staff/AdvanceRequestForm";
import { ActivateStaffLink } from "@/components/staff/ActivateStaffLink";
import { BreakCard } from "@/components/staff/BreakCard";
import { ClockCard } from "@/components/staff/ClockCard";
import { DocumentUploadForm } from "@/components/staff/DocumentUploadForm";
import { FeedbackForm } from "@/components/staff/FeedbackForm";
import { LeaveRequestForm } from "@/components/staff/LeaveRequestForm";
import { InstallStaffAppCard } from "@/components/staff/InstallStaffAppCard";
import { ShiftAlertsCard } from "@/components/staff/ShiftAlertsCard";
import { TeamAlertsCard, type TeamAlertItem } from "@/components/staff/TeamAlertsCard";
import { TeamFeedbackCard, type TeamFeedbackCardItem } from "@/components/staff/TeamFeedbackCard";
import {
  TeamRequestsCard,
  type TeamAdvanceItem,
  type TeamClockItem,
  type TeamLeaveItem
} from "@/components/staff/TeamRequestsCard";
import { LOCATION_STATUS_LABELS, isStaleOpenSession, toLocalInputValue, type LocationStatus } from "@/lib/staff-attendance";
import { hasStaffPagePin } from "@/lib/staff-page-pin";
import {
  getOpenTeamFeedback,
  getPendingAdvancesForOwner,
  getPendingTeamRequests,
  getTeamAlertsView,
  type TeamAlertsView
} from "@/lib/staff-team-alerts-data";
import { staffPushPublicKey } from "@/lib/staff-push";
import {
  getCafeLocation,
  getLatestDecidedClockRequest,
  getAttendanceSessions,
  getOpenSession,
  getPendingClockRequests,
  getShiftReminderSettings
} from "@/lib/staff-attendance-data";
import {
  formatRestaurantDate,
  formatRestaurantShortDateTime,
  formatRestaurantTime,
  getRestaurantDateKey
} from "@/lib/date-time";
import {
  EMPLOYMENT_TYPE_LABELS,
  STAFF_DOCUMENT_LABELS,
  canViewStaffSalaries,
  currentDocumentIds,
  documentChecklist,
  documentDisplayName,
  documentExpiryState,
  expiryPhrase,
  serviceLengthLabel,
  summarizeChecklist
} from "@/lib/staff";
import { SUBMISSION_STATUS_LABELS, submissionDisplayName } from "@/lib/staff-document-submissions";
import { STAFF_DEVICE_COOKIE, getStaffPortalView } from "@/lib/staff-portal-data";
import { cancelStaffDocumentSubmissionAction } from "./document-actions";
import { WEEKDAY_LABELS, addDays, dayLines, isoWeekday, mondayOf, shortDate, weekRangeLabel } from "@/lib/staff-roster";
import {
  DEFAULT_SHIFT_REMINDER_SETTINGS,
  isWithinReminderWindow,
  nextUpcomingShift,
  type ShiftReminderSettings
} from "@/lib/staff-shift-reminder";
import {
  LEAVE_STATUS_LABELS,
  LEAVE_TYPE_LABELS,
  annualBalance,
  calendarDays,
  approvedLeaveByDate,
  formatDays,
  type LeaveRequest
} from "@/lib/staff-leave";
import { getLeaveAdjustments, getLeaveRequests } from "@/lib/staff-leave-data";
import { formatCurrency } from "@/lib/currency";
import { PAYROLL_STATUS_LABELS, fromFils, monthKeyOf, monthLabel } from "@/lib/staff-payroll";
import { getReleasedPayslipsForStaff } from "@/lib/staff-payroll-data";
import { getPublishedRosterForStaff } from "@/lib/staff-roster-data";
import { ADVANCE_STATUS_LABELS, advanceBalances, type AdvanceRepayment, type SalaryAdvance } from "@/lib/staff-advances";
import { getAdvanceRoom, getAdvances, getRepayments } from "@/lib/staff-advances-data";
import { getRestaurantLocalization } from "@/lib/localization";
import { runAutoClockOut } from "@/lib/staff-auto-clock-out";
import {
  FEEDBACK_CATEGORY_LABELS,
  FEEDBACK_STATUSES,
  FEEDBACK_STATUS_LABELS,
  type FeedbackCategory,
  type StaffFeedback
} from "@/lib/staff-feedback";
import { getMyFeedback } from "@/lib/staff-feedback-data";
import { NO_SESSION_CHECKLISTS, type SessionChecklists } from "@/lib/staff-checklist";
import { getChecklistViewsForSession } from "@/lib/staff-checklist-data";
import type { StaffBreak } from "@/lib/staff-breaks";
import { getOpenBreak } from "@/lib/staff-breaks-data";

// Private page a staff member opens from the WhatsApp link (no login).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My staff page",
  robots: { index: false, follow: false }
};

export default async function StaffPortalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const jar = await cookies();
  let view: Awaited<ReturnType<typeof getStaffPortalView>> = null;
  try {
    view = await getStaffPortalView(token, jar.get(STAFF_DEVICE_COOKIE)?.value);
  } catch {
    view = null;
  }
  if (!view) notFound();

  const { restaurant, staff } = view;

  if (view.access !== "this_device") {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col px-5 py-8">
        <p className="text-xs font-black uppercase tracking-[0.2em] text-leaf">{restaurant.name}</p>
        <h1 className="mt-2 text-2xl font-black">Hi {staff.full_name}</h1>
        {view.access === "unbound" ? (
          <>
            <p className="mt-3 text-stone-600">
              This is your personal staff page. It will work only on the phone you open it on first, so open it on
              your own phone.
            </p>
            <ActivateStaffLink token={token} />
          </>
        ) : (
          <p className="mt-4 rounded-lg bg-amber-50 p-4 text-sm font-semibold text-amber-900" role="alert">
            This link is already active on another phone. If you changed your phone, ask your manager to reset your
            link.
          </p>
        )}
      </main>
    );
  }

  const today = getRestaurantDateKey(new Date(), restaurant);
  const currentDocs = currentDocumentIds(view.documents);
  const waitingTypes = new Set(
    view.submissions.filter((submission) => submission.status === "pending").map((submission) => submission.document_type)
  );
  // Still needed, leaving out documents already sent and waiting for the owner.
  const missingDocs = summarizeChecklist(
    documentChecklist(view.staff.document_profile ?? "food_handler", view.documents, today)
  ).missing.filter((type) => !waitingTypes.has(type));
  const thisWeek = mondayOf(today);
  let roster: Awaited<ReturnType<typeof getPublishedRosterForStaff>> = [];
  let openSession: Awaited<ReturnType<typeof getOpenSession>> = null;
  let leaveRequests: LeaveRequest[] = [];
  let leaveAdjustments: Awaited<ReturnType<typeof getLeaveAdjustments>> = [];
  let payslips: Awaited<ReturnType<typeof getReleasedPayslipsForStaff>> = [];
  let advances: SalaryAdvance[] = [];
  let repayments: AdvanceRepayment[] = [];
  let advanceRoom: Awaited<ReturnType<typeof getAdvanceRoom>> = null;
  let locationRequired = false;
  let pendingClock: Awaited<ReturnType<typeof getPendingClockRequests>>[number] | null = null;
  let decidedClock: Awaited<ReturnType<typeof getLatestDecidedClockRequest>> = null;
  try {
    const [cafeInfo, pendingClocks, decided] = await Promise.all([
      getCafeLocation(restaurant.id),
      getPendingClockRequests(restaurant.id, staff.id),
      getLatestDecidedClockRequest(restaurant.id, staff.id)
    ]);
    locationRequired = cafeInfo.mode === "require" && cafeInfo.cafe !== null;
    pendingClock = pendingClocks[0] ?? null;
    decidedClock = decided;
  } catch {
    pendingClock = null;
  }
  // Close a shift left open past the auto clock-out time first. Never blocks the page.
  await runAutoClockOut(restaurant.id, new Date().toISOString()).catch(() => null);
  try {
    [roster, openSession, leaveRequests, leaveAdjustments, payslips, advances, repayments] = await Promise.all([
      getPublishedRosterForStaff(restaurant.id, staff.id, [thisWeek, addDays(thisWeek, 7)]),
      getOpenSession(restaurant.id, staff.id),
      getLeaveRequests(restaurant.id, staff.id),
      getLeaveAdjustments(restaurant.id, staff.id),
      getReleasedPayslipsForStaff(restaurant.id, staff.id),
      getAdvances(restaurant.id, staff.id),
      getRepayments(restaurant.id, staff.id)
    ]);
  } catch {
    roster = [];
  }
  try {
    advanceRoom = await getAdvanceRoom(restaurant.id, staff.id);
  } catch {
    advanceRoom = null;
  }
  let myFeedback: StaffFeedback[] = [];
  try {
    myFeedback = (await getMyFeedback(restaurant.id, staff.id)).slice(0, 8);
  } catch {
    myFeedback = [];
  }
  // Their latest shift was closed automatically: tell them, until they clock in again.
  let autoClockedOut: string | null = null;
  if (!openSession) {
    try {
      const recent = await getAttendanceSessions(restaurant.id, addDays(today, -2), today, staff.id);
      const latest = [...recent].sort((a, b) => Date.parse(b.clock_in_at) - Date.parse(a.clock_in_at))[0];
      if (latest?.out_source === "auto" && latest.clock_out_at) {
        autoClockedOut = `${shortDate(latest.work_date)} shift: you were clocked out automatically at ${formatRestaurantTime(
          latest.clock_out_at,
          restaurant
        )}, when it ended, because you didn't clock out. Stayed later? Tell your manager so they can fix it.`;
      }
    } catch {
      autoClockedOut = null;
    }
  }
  let openBreak: StaffBreak | null = null;
  if (openSession) {
    try {
      openBreak = await getOpenBreak(restaurant.id, openSession.id);
    } catch {
      openBreak = null;
    }
  }
  let checklists: SessionChecklists = NO_SESSION_CHECKLISTS;
  if (openSession) {
    try {
      checklists = await getChecklistViewsForSession(restaurant.id, openSession);
    } catch {
      checklists = NO_SESSION_CHECKLISTS;
    }
  }
  // Linked owners/managers: the team's alerts (null for everyone else).
  let team: TeamAlertsView | null = null;
  try {
    team = await getTeamAlertsView(restaurant.id, staff.id);
  } catch {
    team = null;
  }
  const teamItems: TeamAlertItem[] = (team?.alerts ?? []).map((alert, index) => ({
    id: alert.id,
    kind: alert.kind,
    title: alert.title,
    body: alert.body,
    whatsappStatus: alert.whatsapp_status,
    time:
      getRestaurantDateKey(new Date(alert.created_at), restaurant) === getRestaurantDateKey(new Date(), restaurant)
        ? formatRestaurantTime(alert.created_at, restaurant)
        : formatRestaurantShortDateTime(alert.created_at, restaurant),
    unread: index < (team?.unread ?? 0)
  }));
  // Requests a linked owner/manager can decide here (never their own).
  let teamLeave: TeamLeaveItem[] = [];
  let teamClock: TeamClockItem[] = [];
  if (team) {
    try {
      const pending = await getPendingTeamRequests(restaurant.id, staff.id);
      teamLeave = pending.leave.map((item) => ({
        id: item.id,
        staffName: item.staffName,
        heading: `${LEAVE_TYPE_LABELS[item.leaveType as keyof typeof LEAVE_TYPE_LABELS] ?? "Leave"} · ${
          item.startDate === item.endDate ? shortDate(item.startDate) : `${shortDate(item.startDate)} – ${shortDate(item.endDate)}`
        }`,
        daysLabel: formatDays(item.days),
        days: item.days,
        maxDays: calendarDays(item.startDate, item.endDate),
        reason: item.reason
      }));
      teamClock = pending.clock.map((item) => ({
        id: item.id,
        staffName: item.staffName,
        heading: `Clock ${item.intent} at ${formatRestaurantShortDateTime(item.requestedAt, restaurant)}`,
        location: `${LOCATION_STATUS_LABELS[item.locationStatus as LocationStatus] ?? "Location unknown"}${
          item.distanceM !== null ? ` (about ${Math.round(item.distanceM)} m away)` : ""
        }`,
        note: item.note
      }));
    } catch {
      teamLeave = [];
      teamClock = [];
    }
  }
  // Owners also decide salary advances here (with their PIN); owners and managers reply to staff messages.
  const teamIsOwner = Boolean(team && canViewStaffSalaries(team.role));
  let teamAdvances: TeamAdvanceItem[] = [];
  let teamHasPin = false;
  let teamFeedback: TeamFeedbackCardItem[] = [];
  if (team) {
    const [advanceResult, pinResult, feedbackResult] = await Promise.allSettled([
      teamIsOwner ? getPendingAdvancesForOwner(restaurant.id, staff.id) : Promise.resolve([]),
      teamIsOwner ? hasStaffPagePin(restaurant.id, staff.id) : Promise.resolve(false),
      getOpenTeamFeedback(restaurant.id, staff.id, teamIsOwner)
    ]);
    if (advanceResult.status === "fulfilled") {
      teamAdvances = advanceResult.value.map((item) => {
        const overLimit = item.availableFils !== null && item.requestedFils > item.availableFils;
        const room = item.availableFils === null ? "" : formatCurrency(fromFils(item.availableFils), restaurant);
        return {
          id: item.id,
          staffName: item.staffName,
          amountLabel: formatCurrency(fromFils(item.requestedFils), restaurant),
          amount: fromFils(item.requestedFils),
          roomLabel: !item.salaryKnown
            ? "No salary on file, so there's no limit to check."
            : item.availableFils === null
              ? null
              : overLimit
                ? `Over your limit: it allows ${room} more.`
                : `Your limit allows ${room} more.`,
          overLimit,
          reason: item.reason
        };
      });
    }
    teamHasPin = pinResult.status === "fulfilled" && pinResult.value;
    if (feedbackResult.status === "fulfilled") {
      teamFeedback = feedbackResult.value.map((item) => ({
        id: item.id,
        categoryLabel: FEEDBACK_CATEGORY_LABELS[item.category as FeedbackCategory] ?? "Message",
        message: item.message,
        sender: item.senderName ?? "Anonymous",
        ownerOnly: item.ownerOnly,
        status: item.status,
        reply: item.reply,
        time: formatRestaurantShortDateTime(item.createdAt, restaurant)
      }));
    }
  }
  const feedbackStatuses = FEEDBACK_STATUSES.map((value) => ({ value, label: FEEDBACK_STATUS_LABELS[value] }));
  let reminders: ShiftReminderSettings = DEFAULT_SHIFT_REMINDER_SETTINGS;
  try {
    reminders = await getShiftReminderSettings(restaurant.id);
  } catch {
    reminders = DEFAULT_SHIFT_REMINDER_SETTINGS;
  }
  const leaveDates = approvedLeaveByDate(leaveRequests, thisWeek, addDays(thisWeek, 13)).get(staff.id);
  const linesFor = (week: (typeof roster)[number]) => dayLines(week.weekStart, week.entries, leaveDates);
  const todayLine = roster.flatMap(linesFor).find((line) => line.date === today);
  const nowIso = new Date().toISOString();
  const nextShift = nextUpcomingShift({
    nowIso,
    utcOffset: getRestaurantLocalization(restaurant).utcOffset,
    entries: roster.flatMap((week) => week.entries),
    leaveDates
  });
  const nextShiftTime = nextShift ? formatRestaurantTime(nextShift.startIso, restaurant) : null;
  const nextShiftDay = !nextShift
    ? null
    : nextShift.workDate === today
      ? "Today"
      : nextShift.workDate === addDays(today, 1)
        ? "Tomorrow"
        : `${WEEKDAY_LABELS[isoWeekday(nextShift.workDate) - 1]} ${shortDate(nextShift.workDate)}`;
  const pushPublicKey = staffPushPublicKey();
  const shiftStartsSoon = Boolean(
    nextShift &&
      !openSession &&
      reminders.enabled &&
      isWithinReminderWindow(nextShift.startIso, nowIso, reminders.minutes)
  );
  const balance = annualBalance({
    today,
    requests: leaveRequests,
    adjustments: leaveAdjustments
  });
  const myLeave = leaveRequests
    .filter((request) => request.end_date >= addDays(today, -60) && request.status !== "cancelled")
    .sort((a, b) => b.start_date.localeCompare(a.start_date))
    .slice(0, 8);
  const advanceOwed = advanceBalances(advances, repayments).get(staff.id)?.outstandingFils ?? 0;
  const myAdvances = advances.filter((advance) => advance.status !== "cancelled").slice(0, 6);
  const waitingAdvance = advances.some((advance) => advance.status === "requested");

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-5 py-8">
      <p className="text-xs font-black uppercase tracking-[0.2em] text-leaf">{restaurant.name}</p>
      <h1 className="mt-2 text-2xl font-black">{staff.full_name}</h1>
      <p className="text-stone-600">
        {[staff.job_title, EMPLOYMENT_TYPE_LABELS[staff.employment_type]].filter(Boolean).join(" · ")}
      </p>

      {shiftStartsSoon ? (
        <p
          className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm font-bold text-amber-900"
          role="status"
        >
          <BellRing className="mt-0.5 shrink-0" size={16} />
          Your shift starts soon, at {nextShiftTime}. Clock in when you arrive.
        </p>
      ) : null}

      <InstallStaffAppCard />

      <ClockCard
        autoClockedOut={autoClockedOut}
        checklists={checklists.views}
        coveredByOthers={checklists.coveredByOthers}
        clockedInSince={
          openSession
            ? openSession.work_date === today
              ? formatRestaurantTime(openSession.clock_in_at, restaurant)
              : `${shortDate(openSession.work_date)}, ${formatRestaurantTime(openSession.clock_in_at, restaurant)}`
            : null
        }
        openShift={
          openSession
            ? {
                clockInAt: openSession.clock_in_at,
                otherDay: openSession.work_date !== today,
                stale: isStaleOpenSession(openSession, new Date().toISOString()),
                leftEarliest: toLocalInputValue(openSession.clock_in_at, getRestaurantLocalization(restaurant).utcOffset),
                leftLatest: toLocalInputValue(new Date().toISOString(), getRestaurantLocalization(restaurant).utcOffset)
              }
            : null
        }
        locationRequired={locationRequired}
        pendingRequest={
          pendingClock
            ? { id: pendingClock.id, intent: pendingClock.intent, time: formatRestaurantTime(pendingClock.requested_at, restaurant) }
            : null
        }
        rejectedRequest={
          decidedClock?.status === "rejected" && getRestaurantDateKey(new Date(decidedClock.requested_at), restaurant) === today
            ? { intent: decidedClock.intent, time: formatRestaurantTime(decidedClock.requested_at, restaurant) }
            : null
        }
        todayRoster={todayLine && todayLine.text !== "Not scheduled" ? todayLine.text : null}
        takeable={checklists.takeable}
        tickClock={{
          locale: getRestaurantLocalization(restaurant).locale,
          timeZone: getRestaurantLocalization(restaurant).time_zone
        }}
        token={token}
      />

      {openSession ? (
        <BreakCard
          current={
            openBreak
              ? {
                  kind: openBreak.kind,
                  reason: openBreak.reason,
                  since: formatRestaurantTime(openBreak.started_at, restaurant),
                  allowanceMinutes: openBreak.allowance_minutes,
                  backBy: formatRestaurantTime(
                    new Date(Date.parse(openBreak.started_at) + openBreak.allowance_minutes * 60_000).toISOString(),
                    restaurant
                  )
                }
              : null
          }
          isRider={Boolean(staff.rider_id)}
          token={token}
        />
      ) : null}

      {team ? (
        <TeamRequestsCard advances={teamAdvances} clock={teamClock} hasPin={teamHasPin} leave={teamLeave} token={token} />
      ) : null}
      {team ? <TeamFeedbackCard items={teamFeedback} statuses={feedbackStatuses} token={token} /> : null}

      {team ? <TeamAlertsCard alerts={teamItems} token={token} unread={team.unread} /> : null}

      {(reminders.enabled || team) && pushPublicKey ? (
        <ShiftAlertsCard
          minutes={reminders.enabled ? reminders.minutes : null}
          publicKey={pushPublicKey}
          teamAlerts={Boolean(team)}
          token={token}
        />
      ) : null}

      <section className="mt-4 rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs font-bold uppercase text-stone-500">Joined</dt>
            <dd className="font-black">{formatRestaurantDate(`${staff.joining_date}T12:00:00Z`, restaurant)}</dd>
          </div>
          <div>
            <dt className="text-xs font-bold uppercase text-stone-500">With us for</dt>
            <dd className="font-black">{serviceLengthLabel(staff.joining_date, today)}</dd>
          </div>
        </dl>
      </section>

      <section className="mt-4 rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
        <h2 className="flex items-center gap-2 font-black">
          <CalendarDays size={18} /> My duty roster
        </h2>
        {nextShift ? (
          <p className="mt-2 text-sm">
            <span className="font-bold text-stone-500">Next shift:</span>{" "}
            <span className="font-black">
              {nextShiftDay} at {nextShiftTime}
            </span>
          </p>
        ) : null}
        {reminders.enabled && roster.length > 0 ? (
          <p className="mt-1 flex items-center gap-1 text-xs text-stone-500">
            <BellRing size={12} /> You&apos;ll get a WhatsApp reminder {reminders.minutes} minutes before each shift.
          </p>
        ) : null}
        {roster.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">Your roster will appear here once your manager publishes it.</p>
        ) : (
          roster.map((week) => (
            <div className="mt-3" key={week.weekStart}>
              <p className="text-xs font-black uppercase text-stone-500">
                {week.weekStart === thisWeek ? "This week" : "Next week"} · {weekRangeLabel(week.weekStart)}
              </p>
              <ul className="mt-1 divide-y divide-stone-100 text-sm">
                {linesFor(week).map((line) => (
                  <li
                    className={`flex justify-between gap-3 py-1.5 ${line.date === today ? "font-black text-leaf" : ""}`}
                    key={line.date}
                  >
                    <span className="shrink-0 font-bold">{line.label}</span>
                    <span className={`text-right ${line.text === "Not scheduled" ? "text-stone-400" : ""}`}>{line.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>

      <section className="mt-4 rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
        <h2 className="flex items-center gap-2 font-black">
          <Plane size={18} /> My leave
        </h2>
        {balance.given || balance.taken || balance.booked ? (
          <p className="mt-2 text-sm">
            Annual leave left: <span className="font-black">{formatDays(balance.balance)}</span>
            {balance.booked ? <span className="text-stone-600"> ({formatDays(balance.booked)} booked)</span> : null}
          </p>
        ) : (
          <p className="mt-2 text-sm text-stone-600">No annual leave days set yet. You can still ask for leave.</p>
        )}
        {myLeave.length > 0 ? (
          <ul className="mt-3 divide-y divide-stone-100 text-sm">
            {myLeave.map((request) => (
              <li className="py-2" key={request.id}>
                <div className="flex justify-between gap-3">
                  <span className="font-bold">
                    {LEAVE_TYPE_LABELS[request.leave_type]} ·{" "}
                    {request.start_date === request.end_date
                      ? shortDate(request.start_date)
                      : `${shortDate(request.start_date)} – ${shortDate(request.end_date)}`}
                  </span>
                  <span
                    className={`shrink-0 text-xs font-black ${
                      request.status === "approved"
                        ? "text-leaf"
                        : request.status === "rejected"
                          ? "text-rose-700"
                          : "text-amber-700"
                    }`}
                  >
                    {LEAVE_STATUS_LABELS[request.status]}
                  </span>
                </div>
                <p className="text-xs text-stone-500">
                  {formatDays(request.days)}
                  {request.decision_note ? ` · ${request.decision_note}` : ""}
                </p>
                {request.status === "pending" ? (
                  <form action={cancelLeaveRequestAction}>
                    <input name="token" type="hidden" value={token} />
                    <input name="request_id" type="hidden" value={request.id} />
                    <button className="focus-ring mt-1 rounded text-xs font-bold text-rose-700 underline" type="submit">
                      Cancel request
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        <LeaveRequestForm today={today} token={token} />
      </section>

      <section className="mt-4 rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
        <h2 className="flex items-center gap-2 font-black">
          <Banknote size={18} /> Salary advance
        </h2>
        {advanceOwed > 0 ? (
          <p className="mt-2 text-sm">
            Still to be taken from your salary:{" "}
            <span className="font-black">{formatCurrency(fromFils(advanceOwed), restaurant)}</span>
          </p>
        ) : (
          <p className="mt-2 text-sm text-stone-600">You don&apos;t owe any advance.</p>
        )}
        {myAdvances.length > 0 ? (
          <ul className="mt-3 divide-y divide-stone-100 text-sm">
            {myAdvances.map((advance) => (
              <li className="py-2" key={advance.id}>
                <div className="flex justify-between gap-3">
                  <span className="font-bold">
                    {formatCurrency(fromFils(advance.amount_fils ?? advance.requested_fils), restaurant)} ·{" "}
                    {shortDate((advance.paid_on ?? advance.created_at).slice(0, 10))}
                  </span>
                  <span
                    className={`shrink-0 text-xs font-black ${
                      advance.status === "paid" || advance.status === "approved"
                        ? "text-leaf"
                        : advance.status === "rejected"
                          ? "text-rose-700"
                          : "text-amber-700"
                    }`}
                  >
                    {ADVANCE_STATUS_LABELS[advance.status]}
                  </span>
                </div>
                {advance.decision_note ? <p className="text-xs text-stone-500">{advance.decision_note}</p> : null}
                {advance.status === "requested" ? (
                  <form action={cancelAdvanceRequestAction}>
                    <input name="token" type="hidden" value={token} />
                    <input name="advance_id" type="hidden" value={advance.id} />
                    <button className="focus-ring mt-1 rounded text-xs font-bold text-rose-700 underline" type="submit">
                      Cancel request
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {advanceRoom && advanceRoom.salaryKnown && !waitingAdvance ? (
          <p className="mt-2 text-xs text-stone-500">
            {advanceRoom.availableFils > 0
              ? `You can ask for up to ${formatCurrency(fromFils(advanceRoom.availableFils), restaurant)}.`
              : `You've reached the advance limit (${advanceRoom.limitPercent}% of your salary).`}
          </p>
        ) : null}
        {waitingAdvance || (advanceRoom && (!advanceRoom.salaryKnown || advanceRoom.availableFils === 0)) ? null : (
          <AdvanceRequestForm currency={getRestaurantLocalization(restaurant).currency_code} token={token} />
        )}
      </section>

      <section className="mt-4 rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
        <h2 className="flex items-center gap-2 font-black">
          <MessageSquareText size={18} /> Ideas &amp; feedback
        </h2>
        <p className="mt-2 text-sm text-stone-600">
          Seen something that wastes money, slows the team down, or upsets customers? Have an idea or a complaint? Tell
          management directly. You can send it without your name.
        </p>
        {myFeedback.length > 0 ? (
          <ul className="mt-3 divide-y divide-stone-100 text-sm">
            {myFeedback.map((item) => (
              <li className="py-2" key={item.id}>
                <div className="flex justify-between gap-3">
                  <span className="font-bold">
                    {FEEDBACK_CATEGORY_LABELS[item.category]} · {shortDate(getRestaurantDateKey(new Date(item.created_at), restaurant))}
                  </span>
                  <span
                    className={`shrink-0 text-xs font-black ${
                      item.status === "done"
                        ? "text-leaf"
                        : item.status === "looking"
                          ? "text-sky-700"
                          : "text-stone-500"
                    }`}
                  >
                    {FEEDBACK_STATUS_LABELS[item.status]}
                  </span>
                </div>
                <p className="line-clamp-2 text-xs text-stone-500">
                  {item.anonymous ? "Without your name · " : item.owner_only ? "Owner only · " : ""}
                  {item.message}
                </p>
                {item.reply ? <p className="mt-1 rounded bg-stone-50 p-2 text-xs font-semibold">Reply: {item.reply}</p> : null}
              </li>
            ))}
          </ul>
        ) : null}
        <FeedbackForm token={token} />
      </section>

      <section className="mt-4 rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
        <h2 className="flex items-center gap-2 font-black">
          <FileText size={18} /> My documents
        </h2>
        {view.documents.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">No documents recorded yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-stone-100 text-sm">
            {view.documents
              .filter((doc) => currentDocs.has(doc.id))
              .map((doc) => {
                const state = documentExpiryState(doc.expires_on, today);
                return (
                  <li className="flex items-center justify-between gap-3 py-2" key={doc.id}>
                    <span className="font-bold">{documentDisplayName(doc)}</span>
                    <span
                      className={`text-xs font-black ${
                        state === "expired" ? "text-rose-700" : state === "expiring" ? "text-amber-700" : "text-stone-500"
                      }`}
                    >
                      {doc.expires_on ? expiryPhrase(doc.expires_on, today) : "No expiry date"}
                    </span>
                  </li>
                );
              })}
          </ul>
        )}
        {view.submissions.length > 0 ? (
          <div className="mt-3">
            <h3 className="text-xs font-black uppercase text-stone-500">Sent by you</h3>
            <ul className="mt-1 divide-y divide-stone-100 text-sm">
              {view.submissions.map((submission) => (
                <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={submission.id}>
                  <div className="min-w-0">
                    <p className="font-bold">{submissionDisplayName(submission)}</p>
                    <p
                      className={`text-xs font-black ${
                        submission.status === "rejected"
                          ? "text-rose-700"
                          : submission.status === "approved"
                            ? "text-leaf"
                            : "text-amber-700"
                      }`}
                    >
                      {SUBMISSION_STATUS_LABELS[submission.status]}
                      {submission.status === "rejected" && submission.review_note ? `: ${submission.review_note}` : ""}
                    </p>
                  </div>
                  {submission.status === "pending" ? (
                    <form action={cancelStaffDocumentSubmissionAction}>
                      <input name="token" type="hidden" value={token} />
                      <input name="submission_id" type="hidden" value={submission.id} />
                      <button
                        className="focus-ring rounded-lg border border-stone-200 px-3 py-1 text-xs font-black text-stone-700"
                        type="submit"
                      >
                        Cancel
                      </button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {missingDocs.length > 0 ? (
          <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-black">Please send a photo of, or give your manager a copy of:</p>
            <ul className="mt-1 list-inside list-disc">
              {missingDocs.map((type) => (
                <li key={type}>{STAFF_DOCUMENT_LABELS[type]}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <DocumentUploadForm missing={missingDocs} token={token} />
        <p className="mt-2 text-xs text-stone-500">
          If a document is about to expire, please renew it and send a photo of the new one.
        </p>
      </section>

      <section className="mt-4 rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
        <h2 className="flex items-center gap-2 font-black">
          <ReceiptText size={18} /> My payslips
        </h2>
        {payslips.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">Your payslips will appear here each month.</p>
        ) : (
          <ul className="mt-2 divide-y divide-stone-100 text-sm">
            {payslips.map(({ payslip, run }) => (
              <li key={payslip.id}>
                <Link
                  className="focus-ring flex items-center justify-between gap-3 py-2"
                  href={`/staff/${token}/payslips/${payslip.id}`}
                >
                  <span className="font-bold">{monthLabel(monthKeyOf(run.period_month))}</span>
                  <span className="text-right">
                    <span className="font-black">{formatCurrency(fromFils(payslip.net_fils), restaurant)}</span>
                    <span className="block text-xs text-stone-500">{PAYROLL_STATUS_LABELS[run.status]}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="mt-6 text-center text-xs text-stone-400">Keep this link private. Only you can open it, on this phone.</p>
    </main>
  );
}

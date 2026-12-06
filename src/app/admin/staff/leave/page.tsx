import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cancelApprovedLeaveAction } from "@/app/admin/staff/leave/actions";
import { LeaveAdjustmentForm, LeaveDecisionForm, RecordLeaveForm } from "@/components/admin/LeaveForms";
import { STAFF_MANAGEMENT_ROLES } from "@/lib/staff";
import { getStaffDirectory, staffToday } from "@/lib/staff-data";
import {
  LEAVE_STATUS_LABELS,
  LEAVE_TYPE_LABELS,
  annualBalance,
  formatDays,
  sickDaysInYear,
  sickPayBands,
  type LeaveRequest
} from "@/lib/staff-leave";
import { getLeaveAdjustments, getLeaveRequests } from "@/lib/staff-leave-data";
import { shortDate } from "@/lib/staff-roster";
import { requireRestaurantRole } from "@/lib/super-admin-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Leave" };

function range(request: Pick<LeaveRequest, "start_date" | "end_date">) {
  return request.start_date === request.end_date
    ? shortDate(request.start_date)
    : `${shortDate(request.start_date)} – ${shortDate(request.end_date)}`;
}

const card = "mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm";

export default async function StaffLeavePage() {
  const session = await requireRestaurantRole([...STAFF_MANAGEMENT_ROLES]);
  const today = staffToday(session.restaurant);
  const year = Number(today.slice(0, 4));
  const [{ staff }, requests, adjustments] = await Promise.all([
    getStaffDirectory(session.restaurantId),
    getLeaveRequests(session.restaurantId),
    getLeaveAdjustments(session.restaurantId)
  ]);
  const names = new Map(staff.map((member) => [member.id, member.full_name]));
  const current = staff.filter((member) => member.status !== "left");

  const pending = requests
    .filter((request) => request.status === "pending")
    .sort((a, b) => a.start_date.localeCompare(b.start_date));
  const upcoming = requests
    .filter((request) => request.status === "approved" && request.end_date >= today)
    .sort((a, b) => a.start_date.localeCompare(b.start_date));
  const history = requests
    .filter((request) => !(request.status === "pending") && !(request.status === "approved" && request.end_date >= today))
    .slice(0, 30);

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 pb-28 sm:px-6 lg:px-8">
      <Link className="focus-ring inline-flex items-center gap-1 rounded text-sm font-bold text-leaf" href="/admin/staff">
        <ArrowLeft size={16} /> Staff
      </Link>
      <h1 className="mt-2 text-3xl font-black">Leave</h1>

      <section aria-label="Waiting for approval" className={card}>
        <h2 className="text-lg font-black">Waiting for approval {pending.length ? `(${pending.length})` : ""}</h2>
        {pending.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">No requests waiting. Staff request leave from their private link.</p>
        ) : (
          <ul className="mt-3 divide-y divide-stone-100">
            {pending.map((request) => (
              <li className="grid gap-3 py-3 lg:grid-cols-[1fr_26rem]" key={request.id}>
                <div className="text-sm">
                  <p className="font-black">{names.get(request.staff_id) ?? "Staff member"}</p>
                  <p>
                    {LEAVE_TYPE_LABELS[request.leave_type]} · {range(request)} · {formatDays(request.days)}
                  </p>
                  {request.reason ? <p className="mt-1 text-stone-600">“{request.reason}”</p> : null}
                  {request.start_date < today ? (
                    <p className="mt-1 text-xs font-bold text-amber-800">Already started</p>
                  ) : null}
                </div>
                <LeaveDecisionForm days={request.days} requestId={request.id} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="On leave now and upcoming" className={card}>
        <h2 className="text-lg font-black">On leave now and coming up</h2>
        {upcoming.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">Nobody has approved leave coming up.</p>
        ) : (
          <ul className="mt-3 divide-y divide-stone-100 text-sm">
            {upcoming.map((request) => (
              <li className="flex flex-wrap items-center justify-between gap-3 py-2" key={request.id}>
                <span>
                  <span className="font-black">{names.get(request.staff_id) ?? "Staff member"}</span> ·{" "}
                  {LEAVE_TYPE_LABELS[request.leave_type]} · {range(request)} · {formatDays(request.days)}
                  {request.start_date <= today ? <span className="ml-2 font-bold text-sky-800">On leave now</span> : null}
                </span>
                <form action={cancelApprovedLeaveAction}>
                  <input name="request_id" type="hidden" value={request.id} />
                  <button className="focus-ring rounded text-xs font-bold text-rose-700 underline" type="submit">
                    Cancel leave
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-stone-500">
          Approving leave removes that person&apos;s shifts on those days. Cancelling leave doesn&apos;t put the shifts
          back; add them on the roster.
        </p>
      </section>

      <section aria-label="Balances" className={`${card} overflow-x-auto`}>
        <h2 className="text-lg font-black">Balances</h2>
        <table className="mt-3 w-full min-w-[44rem] text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-stone-500">
            <tr>
              <th className="py-2 pr-3">Staff</th>
              <th className="py-2 pr-3">Annual earned</th>
              <th className="py-2 pr-3">Adjusted</th>
              <th className="py-2 pr-3">Taken</th>
              <th className="py-2 pr-3">Booked</th>
              <th className="py-2 pr-3">Annual left</th>
              <th className="py-2 pr-3">Sick days {year}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {current.map((member) => {
              const own = requests.filter((request) => request.staff_id === member.id);
              const balance = annualBalance({
                joiningDate: member.joining_date,
                today,
                requests: own,
                adjustments: adjustments.filter((adjustment) => adjustment.staff_id === member.id)
              });
              const sick = sickDaysInYear(own, year);
              const bands = sickPayBands(sick);
              return (
                <tr key={member.id}>
                  <td className="py-2 pr-3 font-black">
                    <Link className="hover:underline" href={`/admin/staff/${member.id}`}>
                      {member.full_name}
                    </Link>
                  </td>
                  <td className="py-2 pr-3">{balance.accrued}</td>
                  <td className="py-2 pr-3">{balance.adjustments > 0 ? `+${balance.adjustments}` : balance.adjustments}</td>
                  <td className="py-2 pr-3">{balance.taken}</td>
                  <td className="py-2 pr-3">
                    {balance.booked}
                    {balance.pending ? <span className="text-stone-500"> (+{balance.pending} asked)</span> : null}
                  </td>
                  <td className={`py-2 pr-3 font-black ${balance.balance < 0 ? "text-rose-700" : ""}`}>{balance.balance}</td>
                  <td className="py-2 pr-3">
                    {sick}
                    {bands.half || bands.unpaid ? (
                      <span className="block text-xs text-amber-800">
                        {bands.half ? `${bands.half} half pay` : ""}
                        {bands.half && bands.unpaid ? ", " : ""}
                        {bands.unpaid ? `${bands.unpaid} unpaid` : ""}
                      </span>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-stone-500">
          Estimates based on a common reading of UAE labour law: no annual leave in the first 6 months, then 2 days a
          month in the first year and 30 days a year after that. Sick leave: 15 days full pay, 30 half pay, then 45
          unpaid a year. Carry-forward and part-time rules aren&apos;t applied — check with your PRO and use adjustments
          to set the right balance.
        </p>
        <div className="mt-4 border-t border-stone-100 pt-4">
          <h3 className="text-sm font-black">Adjust a balance</h3>
          <p className="mb-2 text-xs text-stone-500">Use this for opening balances when you start, carry-forward or corrections.</p>
          <LeaveAdjustmentForm staff={current} />
        </div>
      </section>

      <section aria-label="Record leave" className={card}>
        <h2 className="text-lg font-black">Record leave for someone</h2>
        <p className="mt-1 text-sm text-stone-600">For leave agreed in person or by phone. It is approved straight away.</p>
        <div className="mt-3">
          <RecordLeaveForm staff={current} today={today} />
        </div>
      </section>

      {history.length > 0 ? (
        <section aria-label="History" className={card}>
          <h2 className="text-lg font-black">Past and decided</h2>
          <ul className="mt-3 divide-y divide-stone-100 text-sm">
            {history.map((request) => (
              <li className="flex flex-wrap justify-between gap-2 py-2" key={request.id}>
                <span>
                  <span className="font-bold">{names.get(request.staff_id) ?? "Staff member"}</span> ·{" "}
                  {LEAVE_TYPE_LABELS[request.leave_type]} · {range(request)} · {formatDays(request.days)}
                  {request.decision_note ? <span className="text-stone-500"> · {request.decision_note}</span> : null}
                </span>
                <span
                  className={`text-xs font-black ${
                    request.status === "approved" ? "text-leaf" : request.status === "rejected" ? "text-rose-700" : "text-stone-500"
                  }`}
                >
                  {request.status === "approved" ? "Taken" : LEAVE_STATUS_LABELS[request.status]}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}

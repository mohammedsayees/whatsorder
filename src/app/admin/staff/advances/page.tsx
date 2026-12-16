import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cancelAdvanceAction } from "@/app/admin/staff/advances/actions";
import {
  AdvanceDecisionForm,
  AdvanceLimitForm,
  AdvanceRepaymentForm,
  MarkAdvanceGivenForm,
  RecordAdvanceForm
} from "@/components/admin/AdvanceForms";
import { formatCurrency } from "@/lib/currency";
import { STAFF_SALARY_ROLES } from "@/lib/staff";
import {
  ADVANCE_PAYMENT_LABELS,
  ADVANCE_STATUS_LABELS,
  REPAYMENT_SOURCE_LABELS,
  advanceBalances
} from "@/lib/staff-advances";
import {
  getAdvanceLimitPercent,
  getAdvanceRoom,
  getAdvances,
  getRepayments,
  getVoidedAdvancePaidOuts
} from "@/lib/staff-advances-data";
import { getStaffDirectory, staffToday } from "@/lib/staff-data";
import { fromFils } from "@/lib/staff-payroll";
import { shortDate } from "@/lib/staff-roster";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Salary advances" };

const card = "mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm";

export default async function StaffAdvancesPage() {
  const session = await requireRestaurantRole([...STAFF_SALARY_ROLES], { area: "staff" });
  const today = staffToday(session.restaurant);
  const admin = getSupabaseAdmin();
  const [{ staff }, advances, repayments, openShift, limitPercent] = await Promise.all([
    getStaffDirectory(session.restaurantId),
    getAdvances(session.restaurantId),
    getRepayments(session.restaurantId),
    admin && !session.restaurant.staff_only
      ? admin.from("restaurant_shifts").select("id").eq("restaurant_id", session.restaurantId).eq("status", "open").maybeSingle()
      : Promise.resolve({ data: null }),
    getAdvanceLimitPercent(session.restaurantId)
  ]);
  const hasOpenShift = Boolean(openShift.data);
  const voided = await getVoidedAdvancePaidOuts(
    session.restaurantId,
    advances.map((advance) => advance.shift_paid_out_id).filter((id): id is string => Boolean(id))
  );
  const names = new Map(staff.map((member) => [member.id, member.full_name]));
  const money = (fils: number) => formatCurrency(fromFils(fils), session.restaurant);
  const plain = (fils: number) => (fils / 100).toFixed(2);

  const waiting = advances.filter((advance) => advance.status === "requested");
  const rooms = new Map(
    await Promise.all(
      waiting.map(async (advance) => [advance.staff_id, await getAdvanceRoom(session.restaurantId, advance.staff_id)] as const)
    )
  );
  const approved = advances.filter((advance) => advance.status === "approved");
  const owedBy = advanceBalances(advances, repayments);
  const balances = [...owedBy.entries()]
    .filter(([, balance]) => balance.outstandingFils > 0)
    .sort((a, b) => (names.get(a[0]) ?? "").localeCompare(names.get(b[0]) ?? ""));
  const totalOwed = balances.reduce((sum, [, balance]) => sum + balance.outstandingFils, 0);
  const history = [
    ...advances
      .filter((advance) => advance.status === "paid")
      .map((advance) => ({
        key: `a-${advance.id}`,
        date: advance.paid_on as string,
        staffId: advance.staff_id,
        text: `Given · ${advance.payment_method ? ADVANCE_PAYMENT_LABELS[advance.payment_method] : ""}`,
        note: advance.reason,
        fils: advance.amount_fils ?? 0,
        flag: advance.shift_paid_out_id && voided.has(advance.shift_paid_out_id) ? "Till paid-out was voided on the shift: check this advance." : null
      })),
    ...repayments.map((repayment) => ({
      key: `r-${repayment.id}`,
      date: repayment.recorded_at.slice(0, 10),
      staffId: repayment.staff_id,
      text: REPAYMENT_SOURCE_LABELS[repayment.source],
      note: repayment.note,
      fils: -repayment.amount_fils,
      flag: null
    }))
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 40);

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 pb-28 sm:px-6 lg:px-8">
      <Link className="focus-ring inline-flex items-center gap-1 rounded text-sm font-bold text-leaf" href="/admin/staff">
        <ArrowLeft size={16} /> Staff
      </Link>
      <h1 className="mt-2 text-3xl font-black">Salary advances</h1>
      <p className="mt-2 max-w-3xl text-sm text-stone-600">
        Staff ask from their private link. What&apos;s owed is deducted from the next payroll automatically, keeping total
        deductions within half of that month&apos;s gross pay; the rest carries to the following month. Only owners see
        this page.
      </p>

      <section aria-label="Advance limit" className={card}>
        <h2 className="text-lg font-black">Limit</h2>
        <p className="mt-1 text-sm text-stone-600">
          {limitPercent === null
            ? "No limit: staff can ask for any amount."
            : `An advance plus what someone still owes can't be more than ${limitPercent}% of their monthly salary. Staff can't ask for more; you can approve more only by ticking “Above the limit”.`}{" "}
          For daily or hourly pay, their latest payslip counts as the monthly salary.
        </p>
        <div className="mt-3">
          <AdvanceLimitForm percent={limitPercent} />
        </div>
      </section>

      <section aria-label="Waiting for approval" className={card}>
        <h2 className="text-lg font-black">Waiting for approval {waiting.length ? `(${waiting.length})` : ""}</h2>
        {waiting.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">No requests waiting.</p>
        ) : (
          <ul className="mt-3 divide-y divide-stone-100">
            {waiting.map((advance) => (
              <li className="grid gap-3 py-3 lg:grid-cols-[1fr_26rem]" key={advance.id}>
                <div className="text-sm">
                  <p className="font-black">{names.get(advance.staff_id) ?? "Staff member"}</p>
                  <p>
                    Asked for <span className="font-black">{money(advance.requested_fils)}</span> ·{" "}
                    {shortDate(advance.created_at.slice(0, 10))}
                  </p>
                  {advance.reason ? <p className="mt-1 text-stone-600">“{advance.reason}”</p> : null}
                  {(() => {
                    const room = rooms.get(advance.staff_id);
                    if (!room) return null;
                    const over = advance.requested_fils > room.availableFils;
                    return (
                      <p className={`mt-1 text-xs font-bold ${over ? "text-rose-700" : "text-stone-500"}`}>
                        {room.salaryKnown
                          ? `${over ? "Above the limit: " : "Within the limit: "}up to ${money(room.availableFils)} available (${room.limitPercent}% of salary)`
                          : "No salary set, so the limit can't be checked"}
                      </p>
                    );
                  })()}
                  {(owedBy.get(advance.staff_id)?.outstandingFils ?? 0) > 0 ? (
                    <p className="mt-1 text-xs font-bold text-amber-800">
                      Already owes {money(owedBy.get(advance.staff_id)?.outstandingFils ?? 0)}
                    </p>
                  ) : null}
                </div>
                <AdvanceDecisionForm advanceId={advance.id} amount={plain(advance.requested_fils)} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {approved.length > 0 ? (
        <section aria-label="Approved, not given yet" className={card}>
          <h2 className="text-lg font-black">Approved, not given yet ({approved.length})</h2>
          <ul className="mt-3 divide-y divide-stone-100">
            {approved.map((advance) => (
              <li className="grid gap-3 py-3 lg:grid-cols-[1fr_26rem]" key={advance.id}>
                <div className="text-sm">
                  <p className="font-black">{names.get(advance.staff_id) ?? "Staff member"}</p>
                  <p>{money(advance.amount_fils ?? 0)}</p>
                  <form action={cancelAdvanceAction}>
                    <input name="advance_id" type="hidden" value={advance.id} />
                    <button className="focus-ring mt-1 rounded text-xs font-bold text-rose-700 underline" type="submit">
                      Cancel (not given)
                    </button>
                  </form>
                </div>
                <MarkAdvanceGivenForm advanceId={advance.id} hasOpenShift={hasOpenShift} today={today} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label="Owed" className={card}>
        <h2 className="text-lg font-black">Owed {totalOwed > 0 ? `· ${money(totalOwed)}` : ""}</h2>
        {balances.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">Nobody owes an advance.</p>
        ) : (
          <ul className="mt-3 divide-y divide-stone-100">
            {balances.map(([staffId, balance]) => (
              <li className="grid gap-2 py-3" key={staffId}>
                <p className="text-sm">
                  <span className="font-black">{names.get(staffId) ?? "Staff member"}</span> owes{" "}
                  <span className="font-black">{money(balance.outstandingFils)}</span>
                  <span className="text-stone-500">
                    {" "}
                    (given {money(balance.givenFils)}, repaid {money(balance.repaidFils)})
                  </span>
                </p>
                <details>
                  <summary className="cursor-pointer text-xs font-bold text-leaf">Paid back in cash or write off</summary>
                  <div className="mt-2">
                    <AdvanceRepaymentForm owed={plain(balance.outstandingFils)} staffId={staffId} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Record an advance" className={card}>
        <h2 className="text-lg font-black">Record an advance already given</h2>
        <p className="mt-1 text-sm text-stone-600">
          For money handed over without a request. {!session.restaurant.staff_only && "Cash from the till is added to the open shift as a paid-out."}
        </p>
        <div className="mt-3">
          <RecordAdvanceForm
            hasOpenShift={hasOpenShift}
            staff={staff.filter((member) => member.status !== "left")}
            today={today}
          />
        </div>
      </section>

      <section aria-label="History" className={card}>
        <h2 className="text-lg font-black">History</h2>
        {history.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">Nothing yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-stone-100 text-sm">
            {history.map((row) => (
              <li className="flex justify-between gap-3 py-2" key={row.key}>
                <span>
                  <span className="font-bold">{names.get(row.staffId) ?? "Staff member"}</span> · {shortDate(row.date)} ·{" "}
                  {row.text}
                  {row.note ? <span className="text-stone-500"> · {row.note}</span> : null}
                  {row.flag ? <span className="block text-xs font-bold text-amber-800">{row.flag}</span> : null}
                </span>
                <span className={`shrink-0 font-black ${row.fils < 0 ? "text-leaf" : ""}`}>
                  {row.fils < 0 ? `− ${money(-row.fils)}` : money(row.fils)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {advances.some((advance) => advance.status === "rejected") ? (
          <p className="mt-3 text-xs text-stone-500">
            Requests not approved:{" "}
            {advances
              .filter((advance) => advance.status === "rejected")
              .slice(0, 10)
              .map(
                (advance) =>
                  `${names.get(advance.staff_id) ?? "Staff"} ${money(advance.requested_fils)} (${ADVANCE_STATUS_LABELS.rejected.toLowerCase()})`
              )
              .join(", ")}
          </p>
        ) : null}
      </section>
    </main>
  );
}

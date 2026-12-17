import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight, Lock } from "lucide-react";
import { deleteDraftPayrollAction, reopenPayrollAction } from "@/app/admin/staff/payroll/actions";
import { DraftPayrollForms, MarkPaidForm, PreparePayrollForm } from "@/components/admin/PayrollForms";
import { formatCurrency } from "@/lib/currency";
import { getRestaurantLocalization } from "@/lib/localization";
import { formatRestaurantDate, formatRestaurantShortDateTime } from "@/lib/date-time";
import { PAY_BASIS_LABELS, STAFF_SALARY_ROLES } from "@/lib/staff";
import { staffToday } from "@/lib/staff-data";
import {
  PAYROLL_STATUS_LABELS,
  canPrepareMonth,
  fromFils,
  monthEnded,
  monthKeyOf,
  monthLabel,
  parsePayrollMonth,
  shiftMonth
} from "@/lib/staff-payroll";
import { buildPayrollCandidates, getPayrollRun, getPayslipsForRun, getRecentPayrollRuns } from "@/lib/staff-payroll-data";
import { requireRestaurantRole } from "@/lib/super-admin-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Payroll" };

const card = "mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm";
const navButton =
  "focus-ring inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm font-bold";

export default async function PayrollPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const [session, query] = await Promise.all([requireRestaurantRole([...STAFF_SALARY_ROLES], { area: "staff" }), searchParams]);
  const restaurant = session.restaurant;
  const today = staffToday(restaurant);
  // Default to last month: payroll is usually run after the month ends.
  const month = parsePayrollMonth(query.month) ?? parsePayrollMonth(shiftMonth(monthKeyOf(today), -1))!;
  const [run, recent] = await Promise.all([
    getPayrollRun(session.restaurantId, month.start),
    getRecentPayrollRuns(session.restaurantId)
  ]);
  const [payslips, preview] = await Promise.all([
    run ? getPayslipsForRun(session.restaurantId, run.id) : Promise.resolve([]),
    run
      ? Promise.resolve(null)
      : buildPayrollCandidates(session.restaurantId, month, getRestaurantLocalization(restaurant).utcOffset)
  ]);
  const money = (fils: number) => formatCurrency(fromFils(fils), restaurant);
  const totals = payslips.reduce(
    (sum, slip) => ({
      gross: sum.gross + slip.gross_fils,
      deductions: sum.deductions + slip.deductions_fils,
      net: sum.net + slip.net_fils
    }),
    { gross: 0, deductions: 0, net: 0 }
  );
  const openAttendance = payslips.filter((slip) => slip.details.openSessions > 0).map((slip) => slip.staff_name);

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 pb-28 sm:px-6 lg:px-8">
      <Link className="focus-ring inline-flex items-center gap-1 rounded text-sm font-bold text-leaf" href="/admin/staff">
        <ArrowLeft size={16} /> Staff
      </Link>
      <h1 className="mt-2 flex items-center gap-2 text-3xl font-black">
        Payroll <Lock className="text-stone-400" size={20} />
      </h1>
      <p className="mt-1 text-sm text-stone-600">Only owners can see payroll.</p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Link className={navButton} href={`/admin/staff/payroll?month=${shiftMonth(month.key, -1)}`}>
          <ChevronLeft size={16} /> Previous
        </Link>
        <p className="px-2 text-lg font-black">{monthLabel(month.key)}</p>
        <Link className={navButton} href={`/admin/staff/payroll?month=${shiftMonth(month.key, 1)}`}>
          Next <ChevronRight size={16} />
        </Link>
        {run ? (
          <span
            className={`rounded-full px-3 py-1 text-xs font-black ${
              run.status === "draft" ? "bg-amber-100 text-amber-900" : run.status === "paid" ? "bg-mint text-leaf" : "bg-sky-100 text-sky-900"
            }`}
          >
            {PAYROLL_STATUS_LABELS[run.status]}
          </span>
        ) : null}
      </div>

      {!run ? (
        <section className={card}>
          {!canPrepareMonth(month, today) ? (
            <p className="text-sm text-stone-600">This month hasn&apos;t started yet.</p>
          ) : (
            <>
              <p className="text-sm text-stone-600">
                {preview?.candidates.length ?? 0} staff member{preview?.candidates.length === 1 ? "" : "s"} with a salary
                worked in {monthLabel(month.key)}. Payslips are calculated from salaries, approved leave and attendance; you
                can check and adjust them before anyone sees them.
              </p>
              {!monthEnded(month, today) ? (
                <p className="mt-2 text-sm font-bold text-amber-800">
                  This month isn&apos;t over yet. Hourly and daily pay will only count attendance so far.
                </p>
              ) : null}
              {preview?.missingSalary.length ? (
                <p className="mt-2 text-sm text-amber-800">
                  No salary set for: {preview.missingSalary.map((member) => member.full_name).join(", ")}. They won&apos;t
                  get a payslip until you add one on their staff page.
                </p>
              ) : null}
              {preview?.notOnPayroll?.length ? (
                <p className="mt-2 text-sm text-stone-500">
                  Not on payroll: {preview.notOnPayroll.map((member) => member.full_name).join(", ")}.
                </p>
              ) : null}
              <div className="mt-4">
                <PreparePayrollForm label={monthLabel(month.key)} month={month.key} />
              </div>
            </>
          )}
        </section>
      ) : (
        <>
          <section className={card}>
            {run.status === "draft" ? (
              <>
                <p className="text-sm text-stone-600">
                  Draft: staff can&apos;t see these payslips yet. Open a payslip to add overtime, bonuses, advances or
                  other deductions. Recalculate after changing salaries, leave or attendance.
                </p>
                {openAttendance.length ? (
                  <p className="mt-2 text-sm font-bold text-amber-800">
                    Not clocked out (not counted): {openAttendance.join(", ")}. Fix it on the attendance page, then
                    recalculate.
                  </p>
                ) : null}
                <div className="mt-4">
                  <DraftPayrollForms runId={run.id} />
                </div>
                <form action={deleteDraftPayrollAction} className="mt-3">
                  <input name="run_id" type="hidden" value={run.id} />
                  <button className="focus-ring rounded text-xs font-bold text-rose-700 underline" type="submit">
                    Delete this draft
                  </button>
                </form>
              </>
            ) : run.status === "finalized" ? (
              <>
                <p className="text-sm text-stone-600">
                  Finalised {run.finalized_at ? formatRestaurantShortDateTime(run.finalized_at, restaurant) : ""}. Staff can
                  see their payslips on their staff page.
                </p>
                <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
                  <MarkPaidForm runId={run.id} today={today} />
                  <form action={reopenPayrollAction}>
                    <input name="run_id" type="hidden" value={run.id} />
                    <button className="focus-ring rounded text-xs font-bold text-stone-600 underline" type="submit">
                      Reopen as draft (hides payslips from staff)
                    </button>
                  </form>
                </div>
              </>
            ) : (
              <p className="text-sm text-stone-600">
                Paid on {run.paid_on ? formatRestaurantDate(`${run.paid_on}T12:00:00Z`, restaurant) : ""}. Payslips are on
                each person&apos;s staff page.
              </p>
            )}
          </section>

          <section aria-label="Payslips" className={`${card} overflow-x-auto`}>
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="py-2 pr-3">Staff</th>
                  <th className="py-2 pr-3">Pay</th>
                  <th className="py-2 pr-3 text-right">Earnings</th>
                  <th className="py-2 pr-3 text-right">Deductions</th>
                  <th className="py-2 pr-3 text-right">Net pay</th>
                  <th className="py-2 pr-3">Paid to</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {payslips.map((slip) => (
                  <tr key={slip.id}>
                    <td className="py-2 pr-3 font-black">
                      <Link className="text-leaf hover:underline" href={`/admin/staff/payroll/${slip.id}`}>
                        {slip.staff_name}
                      </Link>
                      {slip.lines.some((line) => line.source === "manual") ? (
                        <span className="ml-2 text-xs font-bold text-stone-500">edited</span>
                      ) : null}
                    </td>
                    <td className="py-2 pr-3">{PAY_BASIS_LABELS[slip.pay_basis]}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{money(slip.gross_fils)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{slip.deductions_fils ? `−${money(slip.deductions_fils)}` : "–"}</td>
                    <td className="py-2 pr-3 text-right font-black tabular-nums">{money(slip.net_fils)}</td>
                    <td className="py-2 pr-3 text-xs">{slip.iban_last4 ? `${slip.bank_name ?? "Bank"} •••• ${slip.iban_last4}` : "Cash / not set"}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-stone-200 font-black">
                <tr>
                  <td className="py-2 pr-3" colSpan={2}>
                    Total ({payslips.length})
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">{money(totals.gross)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{totals.deductions ? `−${money(totals.deductions)}` : "–"}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{money(totals.net)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </section>
        </>
      )}

      <p className="mt-4 text-xs text-stone-500">
        How pay is calculated: monthly salaries are pro-rated by days employed in the month; unpaid leave is deducted at
        a day&apos;s pay (monthly salary ÷ days in the month), and so is sick leave (sick leave is unpaid). Daily and
        hourly pay use completed attendance. If the owner turned on the late-arrival deduction (Attendance → Late
        rules), it is added for monthly and daily pay. Payroll isn&apos;t added to
        Finance automatically — if you track salaries there, record the total as a Salaries bill.
      </p>

      {recent.length > 0 ? (
        <section aria-label="Recent payroll" className={card}>
          <h2 className="text-lg font-black">Recent months</h2>
          <ul className="mt-2 flex flex-wrap gap-2 text-sm">
            {recent.map((entry) => (
              <li key={entry.id}>
                <Link
                  className="focus-ring inline-flex rounded-full bg-stone-100 px-3 py-1 font-bold hover:bg-stone-200"
                  href={`/admin/staff/payroll?month=${monthKeyOf(entry.period_month)}`}
                >
                  {monthLabel(monthKeyOf(entry.period_month))} · {PAYROLL_STATUS_LABELS[entry.status]}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}

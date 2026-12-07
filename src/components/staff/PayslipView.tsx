import { formatCurrency } from "@/lib/currency";
import { formatRestaurantDate } from "@/lib/date-time";
import { PAY_BASIS_LABELS } from "@/lib/staff";
import { fromFils, monthLabel, monthKeyOf } from "@/lib/staff-payroll";
import type { PayrollRun, Payslip } from "@/lib/staff-payroll-data";
import type { RestaurantLocalization } from "@/lib/types";

/** A printable payslip, used by the owner's payroll page and the staff link. */
export function PayslipView({
  payslip,
  run,
  restaurant
}: {
  payslip: Payslip;
  run: Pick<PayrollRun, "period_month" | "status" | "paid_on" | "currency_code">;
  restaurant: Partial<RestaurantLocalization> & { name: string };
}) {
  const money = (fils: number) =>
    formatCurrency(fromFils(fils), {
      ...restaurant,
      currency_code: run.currency_code as RestaurantLocalization["currency_code"]
    });
  const date = (value: string) => formatRestaurantDate(`${value}T12:00:00Z`, restaurant);
  const earnings = payslip.lines.filter((line) => line.type === "earning");
  const deductions = payslip.lines.filter((line) => line.type === "deduction");
  const details = payslip.details;

  return (
    <article className="rounded-lg border border-stone-200 bg-white p-5 shadow-sm print:border-0 print:shadow-none">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-3">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.2em] text-leaf">{restaurant.name}</p>
          <h2 className="text-xl font-black">Payslip · {monthLabel(monthKeyOf(run.period_month))}</h2>
        </div>
        <div className="text-right text-sm">
          <p className="font-black">{payslip.staff_name}</p>
          <p className="text-stone-600">
            {[payslip.job_title, `${PAY_BASIS_LABELS[payslip.pay_basis]} pay`].filter(Boolean).join(" · ")}
          </p>
        </div>
      </header>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <section>
          <h3 className="text-xs font-black uppercase text-stone-500">Earnings</h3>
          <ul className="mt-1 divide-y divide-stone-100 text-sm">
            {earnings.map((line) => (
              <li className="flex justify-between gap-3 py-1.5" key={line.id}>
                <span>{line.label}</span>
                <span className="font-bold tabular-nums">{money(line.amount_fils)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1 flex justify-between border-t border-stone-200 pt-1.5 text-sm font-black">
            <span>Total earnings</span>
            <span className="tabular-nums">{money(payslip.gross_fils)}</span>
          </p>
        </section>
        <section>
          <h3 className="text-xs font-black uppercase text-stone-500">Deductions</h3>
          {deductions.length === 0 ? (
            <p className="mt-1 py-1.5 text-sm text-stone-500">None</p>
          ) : (
            <ul className="mt-1 divide-y divide-stone-100 text-sm">
              {deductions.map((line) => (
                <li className="flex justify-between gap-3 py-1.5" key={line.id}>
                  <span>{line.label}</span>
                  <span className="font-bold tabular-nums">−{money(line.amount_fils)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1 flex justify-between border-t border-stone-200 pt-1.5 text-sm font-black">
            <span>Total deductions</span>
            <span className="tabular-nums">−{money(payslip.deductions_fils)}</span>
          </p>
        </section>
      </div>

      <p className="mt-4 flex items-center justify-between rounded-lg bg-mint px-4 py-3 text-lg font-black text-leaf">
        <span>Net pay</span>
        <span className="tabular-nums">{money(payslip.net_fils)}</span>
      </p>

      <dl className="mt-4 grid grid-cols-2 gap-2 text-xs text-stone-600 sm:grid-cols-4">
        <div>
          <dt className="font-bold uppercase text-stone-500">Period</dt>
          <dd>
            {date(details.employedFrom)} – {date(details.employedTo)}
          </dd>
        </div>
        {details.daysWorked !== null ? (
          <div>
            <dt className="font-bold uppercase text-stone-500">Days worked</dt>
            <dd>{details.daysWorked}</dd>
          </div>
        ) : null}
        {details.workedMinutes !== null ? (
          <div>
            <dt className="font-bold uppercase text-stone-500">Hours worked</dt>
            <dd>{Math.round((details.workedMinutes / 60) * 100) / 100}</dd>
          </div>
        ) : null}
        {details.sickLeaveDays > 0 ? (
          <div>
            <dt className="font-bold uppercase text-stone-500">Sick days</dt>
            <dd>{details.sickLeaveDays}</dd>
          </div>
        ) : null}
        {details.advanceRemainingFils !== undefined && details.advanceRemainingFils > 0 ? (
          <div>
            <dt className="font-bold uppercase text-stone-500">Advance still owed</dt>
            <dd>{money(details.advanceRemainingFils)}</dd>
          </div>
        ) : null}
        {details.lateArrivals ? (
          <div>
            <dt className="font-bold uppercase text-stone-500">Late arrivals</dt>
            <dd>{details.lateArrivals}</dd>
          </div>
        ) : null}
        <div>
          <dt className="font-bold uppercase text-stone-500">Paid to</dt>
          <dd>{payslip.iban_last4 ? `${payslip.bank_name ?? "Bank"} •••• ${payslip.iban_last4}` : "Cash / not set"}</dd>
        </div>
        {run.paid_on ? (
          <div>
            <dt className="font-bold uppercase text-stone-500">Paid on</dt>
            <dd>{date(run.paid_on)}</dd>
          </div>
        ) : null}
      </dl>
    </article>
  );
}

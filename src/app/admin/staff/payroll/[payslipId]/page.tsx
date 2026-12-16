import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, X } from "lucide-react";
import { removePayslipLineAction } from "@/app/admin/staff/payroll/actions";
import { PayslipLineForm } from "@/components/admin/PayrollForms";
import { PrintButton } from "@/components/staff/PrintButton";
import { PayslipView } from "@/components/staff/PayslipView";
import { formatCurrency } from "@/lib/currency";
import { STAFF_SALARY_ROLES } from "@/lib/staff";
import { fromFils, monthKeyOf } from "@/lib/staff-payroll";
import { getPayrollRunById, getPayslip } from "@/lib/staff-payroll-data";
import { requireRestaurantRole } from "@/lib/super-admin-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Payslip" };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminPayslipPage({ params }: { params: Promise<{ payslipId: string }> }) {
  const [session, { payslipId }] = await Promise.all([requireRestaurantRole([...STAFF_SALARY_ROLES], { area: "staff" }), params]);
  if (!UUID_PATTERN.test(payslipId)) notFound();
  const payslip = await getPayslip(session.restaurantId, payslipId);
  if (!payslip) notFound();
  const run = await getPayrollRunById(session.restaurantId, payslip.run_id);
  if (!run) notFound();
  const manual = payslip.lines.filter((line) => line.source === "manual");

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 pb-28 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link
          className="focus-ring inline-flex items-center gap-1 rounded text-sm font-bold text-leaf"
          href={`/admin/staff/payroll?month=${monthKeyOf(run.period_month)}`}
        >
          <ArrowLeft size={16} /> Payroll
        </Link>
        <PrintButton />
      </div>
      <div className="mt-4">
        <PayslipView payslip={payslip} restaurant={session.restaurant} run={run} />
      </div>

      {run.status === "draft" ? (
        <section className="mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm print:hidden">
          <h2 className="text-lg font-black">Additions and deductions</h2>
          <p className="mt-1 text-sm text-stone-600">
            For overtime, bonuses, salary advances, fines and anything else. These stay when you recalculate.
          </p>
          {manual.length > 0 ? (
            <ul className="mt-3 divide-y divide-stone-100 text-sm">
              {manual.map((line) => (
                <li className="flex items-center justify-between gap-3 py-2" key={line.id}>
                  <span>
                    {line.type === "earning" ? "Addition" : "Deduction"}: {line.label} ·{" "}
                    {formatCurrency(fromFils(line.amount_fils), session.restaurant)}
                  </span>
                  <form action={removePayslipLineAction}>
                    <input name="payslip_id" type="hidden" value={payslip.id} />
                    <input name="line_id" type="hidden" value={line.id} />
                    <button aria-label={`Remove ${line.label}`} className="focus-ring rounded p-1 text-stone-500 hover:text-rose-700" type="submit">
                      <X size={14} />
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="mt-3">
            <PayslipLineForm payslipId={payslip.id} />
          </div>
        </section>
      ) : (
        <p className="mt-4 text-sm text-stone-500 print:hidden">
          This payroll is {run.status === "paid" ? "paid" : "finalised"}, so the payslip can&apos;t be changed
          {run.status === "finalized" ? " unless you reopen it as a draft" : ""}.
        </p>
      )}
    </main>
  );
}

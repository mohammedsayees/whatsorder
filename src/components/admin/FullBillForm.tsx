"use client";

import { useState } from "react";

import { createFinanceExpenseAction } from "@/app/admin/finance/actions";
import { BillVendorField } from "@/components/admin/BillVendorField";
import { FinanceTillPaymentFields } from "@/components/admin/FinanceTillPaymentFields";
import { useStickyFormAction } from "@/components/admin/useStickyFormAction";
import type { OpenShiftTill } from "@/lib/finance-paid-out-data";
import { rememberedFor, type SupplierMemory, type VendorChoice, type VendorOption } from "@/lib/vendors";

const field = "focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5";

/** The advanced view's form for a typed bill. */
export function FullBillForm({ canApprove, categories, recurringCosts, supplierMemory, till, tillOpenedAtLabel, today, vendors }: {
  canApprove: boolean;
  categories: { id: string; name: string }[];
  recurringCosts: { id: string; description: string }[];
  supplierMemory: SupplierMemory;
  till: OpenShiftTill | null;
  tillOpenedAtLabel: string;
  today: string;
  vendors: VendorOption[];
}) {
  const [state, onSubmit, pending] = useStickyFormAction(createFinanceExpenseAction, {});
  const [supplier, setSupplier] = useState<VendorChoice>({ type: "none" });
  const [categoryId, setCategoryId] = useState("");
  const [categoryTouched, setCategoryTouched] = useState(false);
  return (
    <form className="mt-6 grid gap-4 rounded-xl border border-stone-200 bg-white p-5 shadow-sm sm:grid-cols-2" onSubmit={onSubmit}>
      <div className="sm:col-span-2">
        <BillVendorField
          choice={supplier}
          onChoose={(choice) => {
            setSupplier(choice);
            const remembered = rememberedFor(supplierMemory, choice, categories.map((item) => item.id));
            if (remembered && !categoryTouched) setCategoryId(remembered.categoryId);
          }}
          vendors={vendors}
        />
      </div>
      <label className="text-sm font-bold sm:col-span-2">Description<input className={field} maxLength={240} name="description" required /></label>
      <label className="text-sm font-bold">Date<input className={field} defaultValue={today} name="incurred_on" required type="date" /></label>
      <label className="text-sm font-bold">Category<select className={field} name="category_id" onChange={(event) => { setCategoryId(event.target.value); setCategoryTouched(true); }} required value={categoryId}><option value="">Choose category</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      <label className="text-sm font-bold">Amount (AED)<input className={field} inputMode="decimal" name="amount" placeholder="0.00" required /></label>
      <label className="text-sm font-bold">VAT amount (AED)<input className={field} inputMode="decimal" name="vat_amount" placeholder="0.00" /></label>
      <label className="flex items-center gap-2 text-sm font-bold sm:col-span-2"><input className="h-4 w-4" name="vat_inclusive" type="checkbox" /> Amount already includes 5% VAT (VAT is split automatically)</label>
      <label className="text-sm font-bold sm:col-span-2">Recurring schedule (optional)<select className={field} name="recurring_cost_id"><option value="">Not linked</option>{recurringCosts.map((cost) => <option key={cost.id} value={cost.id}>{cost.description}</option>)}</select></label>
      <label className="text-sm font-bold">Service period start<input className={field} name="service_period_start" type="date" /></label>
      <label className="text-sm font-bold">Service period end<input className={field} name="service_period_end" type="date" /></label>
      <label className="text-sm font-bold">Payment status<select className={field} name="payment_status"><option value="unpaid">Unpaid</option><option value="paid">Paid</option><option value="partial">Partially paid</option></select></label>
      <label className="text-sm font-bold">Payment method<select className={field} name="payment_method"><option value="">Not recorded</option><option value="cash">Cash</option><option value="card">Card</option><option value="bank_transfer">Bank transfer</option><option value="other">Other</option></select></label>
      <label className="text-sm font-bold">Amount paid so far (AED, for partial payments)<input className={field} inputMode="decimal" name="paid_amount" placeholder="0.00" /></label>
      <label className="text-sm font-bold">Paid on (required when paid)<input className={field} name="paid_on" type="date" /></label>
      {till ? <FinanceTillPaymentFields openedAtLabel={tillOpenedAtLabel} till={till} /> : null}
      {state.error ? <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700 sm:col-span-2" role="alert">{state.error}</p> : null}
      <div className="flex items-end gap-2">
        <button className="focus-ring flex-1 rounded-lg border border-stone-300 px-4 py-3 text-sm font-black disabled:opacity-60" disabled={pending} name="status" value="draft">Save draft</button>
        {canApprove ? <button className="focus-ring flex-1 rounded-lg bg-leaf px-4 py-3 text-sm font-black text-white disabled:opacity-60" disabled={pending} name="status" value="approved">Record expense</button> : null}
      </div>
    </form>
  );
}

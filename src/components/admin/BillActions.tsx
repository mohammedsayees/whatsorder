"use client";

import Link from "next/link";
import { useState } from "react";

import { setBillVendorAction } from "@/app/admin/finance/bills/actions";
import { useStickyFormAction } from "@/components/admin/useStickyFormAction";
import { VendorPicker } from "@/components/admin/VendorPicker";
import type { VendorChoice, VendorOption } from "@/lib/vendors";

const button = "focus-ring rounded-lg px-3 py-2 text-xs font-black disabled:opacity-60";
const outline = `${button} border border-stone-300 bg-white`;

/** Pay, Payments and Set vendor for one saved bill. For Finance approvers. */
export function BillActions({ billId, title, amount, hasVendor, canPay, hasPayments, vendors, children }: {
  billId: string;
  /** The name on the bill. */
  title: string;
  amount: string;
  hasVendor: boolean;
  canPay: boolean;
  hasPayments: boolean;
  vendors: VendorOption[];
  /** The list's own buttons, shown on the same line. */
  children?: React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [choice, setChoice] = useState<VendorChoice>({ type: "none" });
  const [saved, onSave, saving] = useStickyFormAction(async (state: { error?: string; success?: string }, data: FormData) => {
    const result = await setBillVendorAction(state, data);
    if (result.success) setEditing(false);
    return result;
  }, {});
  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-2">
        {canPay ? (
          <Link className={`${button} bg-leaf text-white`} href={`/admin/finance/pay?bill=${billId}`} prefetch={false}>{hasPayments ? "Pay the rest" : "Pay"}</Link>
        ) : null}
        {hasPayments ? (
          <Link className={outline} href={`/admin/finance/bills/${billId}`} prefetch={false}>Payments</Link>
        ) : null}
        {editing ? null : (
          <button className={outline} onClick={() => { setChoice({ type: "none" }); setEditing(true); }} type="button">
            {hasVendor ? "Change vendor" : "Set vendor"}
          </button>
        )}
        {children}
      </div>
      {editing ? (
        <form className="mt-3 rounded-lg border border-stone-200 bg-stone-50 p-3" onSubmit={onSave}>
          <input name="expense_id" type="hidden" value={billId} />
          <p className="font-black">{hasVendor ? "Change vendor" : "Set vendor"}</p>
          <p className="mb-2 mt-0.5 break-words text-xs text-stone-600">Bill from “{title}”, {amount}</p>
          <VendorPicker
            choice={choice}
            hideLabel
            newVendorNote="New vendor. It’s added when you save."
            onChoose={setChoice}
            vendors={vendors}
          />
          <p className="mt-2 text-xs text-stone-600">
            Only the vendor changes. The name on the bill, amount and category stay the same.
          </p>
          <div className="mt-3 flex gap-2">
            <button className={`${button} bg-leaf text-white`} disabled={saving} type="submit">{saving ? "Saving…" : "Save"}</button>
            <button className={outline} onClick={() => setEditing(false)} type="button">Cancel</button>
          </div>
        </form>
      ) : null}
      {editing && saved.error ? <p className="mt-2 text-sm font-bold text-red-700" role="alert">{saved.error}</p>
        : !editing && saved.success ? <p className="mt-2 text-sm font-bold text-emerald-800" role="status">✓ {saved.success}</p> : null}
    </div>
  );
}

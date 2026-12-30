"use client";

import Link from "next/link";
import { useState } from "react";

import { markBillPaidAction } from "@/app/admin/finance/bills/actions";
import { useStickyFormAction } from "@/components/admin/useStickyFormAction";

const methods = [
  ["bank_transfer", "🏦", "Bank transfer"],
  ["card", "💳", "Card"],
  ["cash", "💰", "Cash (not from the till)"],
  ["other", "✳️", "Other"]
] as const;

export function MarkBillPaidForm({ billId, today, returnVendorId }: {
  billId: string;
  today: string;
  returnVendorId: string | null;
}) {
  const [state, onSubmit, pending] = useStickyFormAction(markBillPaidAction, {});
  const [method, setMethod] = useState("");
  return (
    <form className="mt-6 space-y-6" onSubmit={onSubmit}>
      <input name="expense_id" type="hidden" value={billId} />
      {returnVendorId ? <input name="return_vendor_id" type="hidden" value={returnVendorId} /> : null}
      <label className="block text-lg font-black text-ink">
        When was it paid?
        <input
          className="focus-ring mt-2 block w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base font-normal"
          defaultValue={today}
          max={today}
          name="paid_on"
          required
          type="date"
        />
      </label>
      <fieldset>
        <legend className="text-lg font-black text-ink">How was it paid?</legend>
        <div className="mt-2 grid gap-2">
          {methods.map(([value, icon, label]) => (
            <label
              className={`flex min-h-[56px] cursor-pointer items-center gap-3 rounded-xl border-2 px-3 py-3 text-sm font-black has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-leaf ${
                method === value ? "border-leaf bg-mint/60 text-ink" : "border-stone-200 bg-white text-stone-700"
              }`}
              key={value}
            >
              <input
                checked={method === value}
                className="sr-only"
                name="payment_method"
                onChange={() => setMethod(value)}
                required
                type="radio"
                value={value}
              />
              <span aria-hidden className="text-2xl">{icon}</span>
              {label}
            </label>
          ))}
        </div>
        <p className="mt-3 text-sm text-stone-600">
          Paid with cash from the till? Use{" "}
          <Link className="font-bold text-leaf" href="/admin/finance/paid-outs">Paid-outs</Link> instead, so the till stays correct.
        </p>
      </fieldset>
      {state.error ? <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700" role="alert">{state.error}</p> : null}
      <button
        className="focus-ring w-full rounded-xl bg-leaf px-4 py-4 text-base font-black text-white disabled:opacity-50"
        disabled={pending || !method}
        type="submit"
      >
        {pending ? "Saving…" : "Mark as paid"}
      </button>
    </form>
  );
}

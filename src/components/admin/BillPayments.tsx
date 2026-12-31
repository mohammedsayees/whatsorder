"use client";

import Link from "next/link";
import { useState } from "react";

import { undoBillPaymentAction } from "@/app/admin/finance/bills/actions";
import { useStickyFormAction } from "@/components/admin/useStickyFormAction";
import { formatFils } from "@/lib/finance";
import { friendlyDate } from "@/lib/finance-simple";
import type { BillPayment } from "@/lib/vendor-payment-data";
import { PAYMENT_METHODS } from "@/lib/vendor-payments";

const names = (bills: { name: string }[]) =>
  bills.length > 3 ? `${bills.length} other bills` : bills.map((bill) => bill.name).join(" and ").replace(/ and (?=.* and )/g, ", ");

function UndoPayment({ billId, payment, onClose }: { billId: string; payment: BillPayment; onClose: () => void }) {
  const [state, onSubmit, pending] = useStickyFormAction(undoBillPaymentAction, {});
  const fromShift = payment.kind !== "payment";
  return (
    <form className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" onSubmit={onSubmit}>
      <input name="bill_id" type="hidden" value={billId} />
      <input name="payment_id" type="hidden" value={payment.id} />
      <input name="kind" type="hidden" value={payment.kind} />
      <p className="font-black">{fromShift ? "Take this payment off the bill?" : `Undo this payment of ${formatFils(payment.wholeFils)}?`}</p>
      <p className="mt-1 break-words">
        {fromShift
          ? "The shift and its closing report don’t change. The payment goes back to the Paid-outs page."
          : `${payment.alsoPaid.length ? `It also paid ${names(payment.alsoPaid)}, which will need paying again too. ` : ""}This doesn’t move any money at the bank.`}
      </p>
      <label className="mt-3 block font-bold">Why?
        <input className="focus-ring mt-1 block w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 font-normal text-ink" maxLength={300} name="reason" placeholder="e.g. entered twice" required />
      </label>
      {state.error ? <p className="mt-2 font-bold text-red-700" role="alert">{state.error}</p> : null}
      <div className="mt-3 flex gap-2">
        <button className="focus-ring rounded-lg bg-red-700 px-3 py-2 font-black text-white disabled:opacity-60" disabled={pending} type="submit">
          {pending ? "Undoing…" : fromShift ? "Take it off" : "Undo payment"}
        </button>
        <button className="focus-ring rounded-lg border border-stone-300 bg-white px-3 py-2 font-black text-ink" onClick={onClose} type="button">Keep it</button>
      </div>
    </form>
  );
}

/** A bill's payments, each with Undo for Finance approvers. */
export function BillPayments({ billId, payments, canUndo }: {
  billId: string;
  payments: (BillPayment & { who: string | null })[];
  canUndo: boolean;
}) {
  const [undoing, setUndoing] = useState<string | null>(null);
  return (
    <ul className="mt-2 divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white">
      {payments.map((payment) => {
        const how = payment.kind === "cash" ? "Cash from the till"
          : payment.kind === "card" ? "Card, in a shift"
            : PAYMENT_METHODS.find(([value]) => value === payment.method)?.[2] ?? "Method not recorded";
        return (
          <li className="px-4 py-3" key={payment.id}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 text-sm">
                <p className="font-black text-ink">{how}</p>
                <p className="break-words text-stone-600">
                  {[payment.paidOn ? friendlyDate(payment.paidOn) : "Date not recorded", payment.reference, payment.who ? `by ${payment.who}` : null].filter(Boolean).join(" · ")}
                </p>
                {payment.alsoPaid.length ? (
                  <p className="mt-1 break-words text-stone-600">
                    Part of a payment of {formatFils(payment.wholeFils)} that also paid{" "}
                    {payment.alsoPaid.map((bill, index) => (
                      <span key={bill.id}>
                        {index ? index === payment.alsoPaid.length - 1 ? " and " : ", " : ""}
                        <Link className="font-bold text-leaf" href={`/admin/finance/bills/${bill.id}`} prefetch={false}>{bill.name}</Link>
                      </span>
                    ))}.
                  </p>
                ) : null}
              </div>
              <p className="shrink-0 font-black">{formatFils(payment.fils)}</p>
            </div>
            {canUndo ? undoing === payment.id
              ? <UndoPayment billId={billId} onClose={() => setUndoing(null)} payment={payment} />
              : (
                <button className="focus-ring mt-2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-black" onClick={() => setUndoing(payment.id)} type="button">
                  Undo payment
                </button>
              ) : null}
          </li>
        );
      })}
    </ul>
  );
}

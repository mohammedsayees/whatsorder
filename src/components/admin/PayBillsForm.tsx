"use client";

import Link from "next/link";
import { useState } from "react";

import { recordPaymentAction } from "@/app/admin/finance/bills/actions";
import { BillShares, readShares, type Shares } from "@/components/admin/BillShares";
import { useStickyFormAction } from "@/components/admin/useStickyFormAction";
import { formatFils } from "@/lib/finance";
import { friendlyDate } from "@/lib/finance-simple";
import {
  coverInOrder, filsForInput, PAYMENT_METHODS, similarPayments, typedFils, type PayableBill, type SimilarPayment
} from "@/lib/vendor-payments";

const heading = "text-lg font-black text-ink";
const input = "focus-ring mt-1 block w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base font-normal";

/** One payment outside a shift, for one or more bills. Oldest bills come first. */
export function PayBillsForm({ bills, chosenBillId, today, requestId, returnVendorId, payments }: {
  bills: PayableBill[];
  /** The bill the person came from, ticked at first. */
  chosenBillId: string | null;
  today: string;
  requestId: string;
  returnVendorId: string | null;
  payments: SimilarPayment[];
}) {
  const [state, onSubmit, pending] = useStickyFormAction(recordPaymentAction, {});
  const rows = bills.map((bill) => ({
    id: bill.id,
    title: bill.name,
    detail: `${friendlyDate(bill.billDate)} · ${bill.leftFils < bill.totalFils
      ? `${formatFils(bill.leftFils)} left of ${formatFils(bill.totalFils)}` : formatFils(bill.totalFils)}`,
    openFils: bill.leftFils
  }));
  const chosen = bills.find((bill) => bill.id === chosenBillId);
  const [shares, setShares] = useState<Shares>(chosen ? { [chosen.id]: filsForInput(chosen.leftFils) } : {});
  const [total, setTotal] = useState(chosen ? filsForInput(chosen.leftFils) : "");
  // Until a bill is picked by hand, a typed amount picks the oldest bills itself.
  const [picked, setPicked] = useState(Boolean(chosen));
  const [method, setMethod] = useState("");
  const [paidOn, setPaidOn] = useState(today);

  const read = readShares(rows, shares);
  const typedTotal = typedFils(total);
  const tooMuch = typedTotal !== null && read.valid && typedTotal > read.totalFils ? typedTotal - read.totalFils : 0;
  const ready = read.valid && typedTotal === read.totalFils;
  const similar = ready ? similarPayments(payments, read.totalFils, paidOn) : [];

  const change = (next: Shares) => {
    setShares(next);
    setPicked(true);
    const sum = readShares(rows, next).totalFils;
    setTotal(sum ? filsForInput(sum) : "");
  };
  const changeTotal = (value: string) => {
    setTotal(value);
    const fils = typedFils(value);
    if (fils === null) return;
    const { covered } = coverInOrder(bills.filter((bill) => !picked || bill.id in shares), fils);
    setShares(Object.fromEntries(Object.entries(covered)
      .filter(([, amount]) => picked || amount > 0)
      .map(([id, amount]) => [id, amount ? filsForInput(amount) : ""])));
  };

  return (
    <form className="mt-6 space-y-7" onSubmit={onSubmit}>
      <input name="request_id" type="hidden" value={requestId} />
      <input name="bills" type="hidden" value={JSON.stringify(read.ticked)} />
      {returnVendorId ? <input name="return_vendor_id" type="hidden" value={returnVendorId} /> : null}

      <fieldset>
        <legend className={heading}>1. Which bills?</legend>
        <div className="mt-2">
          <BillShares
            onAmount={(id, value) => change({ ...shares, [id]: value })}
            onToggle={(id, ticked) => {
              const next = { ...shares };
              if (ticked) next[id] = filsForInput(rows.find((row) => row.id === id)!.openFils);
              else delete next[id];
              change(next);
            }}
            rows={rows}
            shares={shares}
          />
        </div>
      </fieldset>

      <div>
        <label className={heading}>
          2. How much was paid?
          <span className="mt-2 flex items-center gap-3 rounded-xl border border-stone-300 bg-white px-4 focus-within:outline focus-within:outline-2 focus-within:outline-leaf">
            <span className="text-base font-bold text-stone-500">AED</span>
            <input
              className="w-full bg-transparent py-3 text-2xl font-black outline-none"
              inputMode="decimal"
              onChange={(event) => changeTotal(event.target.value)}
              placeholder="0.00"
              value={total}
            />
          </span>
        </label>
        {tooMuch ? (
          <p className="mt-2 text-sm font-bold text-red-700" role="alert">
            That is {formatFils(tooMuch)} more than the {picked ? "ticked bills" : "bills"}. {picked && bills.length > read.ticked.length ? "Tick another bill, or lower the amount." : "Lower the amount."}
          </p>
        ) : bills.length > 1 ? (
          <p className="mt-2 text-sm text-stone-600">Oldest bills are filled in first. You can change each amount.</p>
        ) : null}
      </div>

      <fieldset className="space-y-4">
        <legend className={heading}>3. When and how?</legend>
        <label className="block text-sm font-bold">Date paid
          <input className={input} max={today} name="paid_on" onChange={(event) => setPaidOn(event.target.value)} required type="date" value={paidOn} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          {PAYMENT_METHODS.map(([value, icon, label]) => (
            <label
              className={`flex min-h-[56px] cursor-pointer items-center gap-2 rounded-xl border-2 px-3 py-2 text-sm font-black has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-leaf ${
                method === value ? "border-leaf bg-mint/60 text-ink" : "border-stone-200 bg-white text-stone-700"
              }`}
              key={value}
            >
              <input checked={method === value} className="sr-only" name="payment_method" onChange={() => setMethod(value)} required type="radio" value={value} />
              <span aria-hidden className="text-xl">{icon}</span>
              {label}
            </label>
          ))}
        </div>
        <label className="block text-sm font-bold">Reference (optional)
          <input className={input} maxLength={100} name="reference" placeholder="e.g. transfer number" />
        </label>
        <p className="text-sm text-stone-600">
          Paying from the till? Use <Link className="font-bold text-leaf" href="/admin/shifts">Shifts</Link>, so the till stays correct.
        </p>
      </fieldset>

      {similar.length ? (
        // Keyed, so a tick given for one amount isn't kept for another.
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" key={`${read.totalFils}-${paidOn}`}>
          <p className="font-black">Is this the same payment?</p>
          <ul className="mt-1 space-y-1">
            {similar.slice(0, 3).map((payment, index) => (
              <li key={index}>
                {formatFils(payment.fils)} was {payment.text}.
                {payment.paidOutId ? (
                  <> <Link className="font-black underline" href={`/admin/finance/paid-outs?paid_out=${payment.paidOutId}${read.ticked[0] ? `&bill=${read.ticked[0].id}` : ""}`}>Use that payment instead</Link></>
                ) : null}
              </li>
            ))}
          </ul>
          <label className="mt-3 flex items-start gap-2 font-bold">
            <input className="mt-0.5 h-5 w-5" required type="checkbox" />
            No, this is another payment
          </label>
        </div>
      ) : null}

      {state.error ? <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700" role="alert">{state.error}</p> : null}
      <button
        className="focus-ring w-full rounded-xl bg-leaf px-4 py-4 text-base font-black text-white disabled:opacity-50"
        disabled={pending || !method || !ready}
        type="submit"
      >
        {pending ? "Saving…" : ready ? `Save payment of ${formatFils(read.totalFils)}` : "Save payment"}
      </button>
    </form>
  );
}

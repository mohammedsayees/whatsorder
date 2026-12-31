"use client";

import Link from "next/link";
import { useState } from "react";

import { convertPaidOutToExpenseAction, payBillsFromPaidOutAction } from "@/app/admin/finance/paid-outs/actions";
import { BillVendorField } from "@/components/admin/BillVendorField";
import { BillShares, readShares, type Shares } from "@/components/admin/BillShares";
import { useStickyFormAction } from "@/components/admin/useStickyFormAction";
import { formatFils } from "@/lib/finance";
import type { PaidOutLinkCandidate, UnbilledPaidOut } from "@/lib/finance-paid-out-data";
import { friendlyDate } from "@/lib/finance-simple";
import { filsForInput } from "@/lib/vendor-payments";
import { rememberedFor, type SupplierMemory, type VendorChoice, type VendorOption } from "@/lib/vendors";

const input = "focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5 text-sm font-normal";
type Vendor = { id: string; name: string };

function FormError({ message }: { message?: string }) {
  return message ? (
    <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-700 sm:col-span-2" role="alert">{message}</p>
  ) : null;
}

/** Use a shift payment on one or more bills. Bills of the same vendor come first. */
export function UseOnBillsForm({ paidOut, vendor, candidates, wantedBillId = null }: {
  paidOut: UnbilledPaidOut;
  vendor: Vendor | null;
  candidates: PaidOutLinkCandidate[];
  wantedBillId?: string | null;
}) {
  const [state, onSubmit, pending] = useStickyFormAction(payBillsFromPaidOutAction, {});
  const [shares, setShares] = useState<Shares>(() => {
    // The bill the person came for, or the first one when the amount is exactly right.
    const first = candidates.find((bill) => bill.id === wantedBillId)
      ?? (candidates[0]?.openFils === paidOut.openFils ? candidates[0] : undefined);
    return first ? { [first.id]: filsForInput(Math.min(first.openFils, paidOut.openFils)) } : {};
  });
  if (candidates.length === 0) {
    return (
      <p className="mt-2 text-sm text-stone-500">
        No bills to pay from the last 120 days. <Link className="font-bold text-leaf" href="/admin/finance">Scan or add the bill</Link> first, then use this payment on it.
      </p>
    );
  }
  const read = readShares(candidates, shares);
  const leftFils = paidOut.openFils - read.totalFils;
  const tickedBills = candidates.filter((bill) => bill.id in shares);
  const otherVendors = [...new Map(tickedBills
    .filter((bill) => vendor && bill.vendor && bill.vendor.id !== vendor.id)
    .map((bill) => [bill.vendor!.id, bill.vendor!.name])).values()];
  const row = (bill: PaidOutLinkCandidate) => ({
    id: bill.id,
    title: bill.invoice_number ? `Invoice ${bill.invoice_number}` : bill.description.slice(0, 80),
    detail: [
      friendlyDate(bill.incurred_on),
      bill.vendor?.name ?? bill.supplier_name,
      bill.status === "draft" ? "not checked yet" : null,
      bill.replaces ? "already marked as paid" : bill.openFils < bill.total_fils ? `${formatFils(bill.openFils)} left of ${formatFils(bill.total_fils)}` : null
    ].filter(Boolean).join(" · "),
    openFils: bill.openFils,
    note: bill.replaces ? "Already marked as paid. This shift payment takes that payment’s place, so it isn’t counted twice." : undefined
  });
  const same = candidates.filter((bill) => vendor && bill.vendor?.id === vendor.id);
  const others = candidates.filter((bill) => !same.includes(bill));
  const list = (rows: PaidOutLinkCandidate[]) => (
    <BillShares
      onAmount={(id, value) => setShares({ ...shares, [id]: value })}
      onToggle={(id, ticked) => {
        const next = { ...shares };
        delete next[id];
        const open = candidates.find((bill) => bill.id === id)!.openFils;
        const free = paidOut.openFils - readShares(candidates, next).totalFils;
        if (ticked) next[id] = filsForInput(Math.max(Math.min(open, free), 0));
        setShares(next);
      }}
      rows={rows.map(row)}
      shares={shares}
    />
  );
  return (
    <form className="mt-3 grid gap-3" onSubmit={onSubmit}>
      <input name="paid_out_id" type="hidden" value={paidOut.paidOutId} />
      <input name="kind" type="hidden" value={paidOut.kind} />
      <input
        name="bills"
        type="hidden"
        value={JSON.stringify(read.ticked.map((bill) => ({
          ...bill, ...(candidates.some(({ id, replaces }) => id === bill.id && replaces) ? { replace: true } : {})
        })))}
      />
      {same.length ? (
        <>
          <div>
            <p className="mb-1 text-sm font-black">Bills from {vendor!.name}</p>
            {list(same)}
          </div>
          {others.length ? (
            <details open={others.some((bill) => bill.id === wantedBillId)}>
              <summary className="focus-ring cursor-pointer py-1 text-sm font-black">Other bills ({others.length})</summary>
              <div className="mt-1">{list(others)}</div>
            </details>
          ) : null}
        </>
      ) : list(candidates)}
      <div aria-live="polite" className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm font-black ${
        leftFils < 0 ? "bg-red-50 text-red-700" : leftFils === 0 ? "bg-emerald-50 text-emerald-800" : "bg-stone-100 text-stone-700"
      }`}>
        <span>{leftFils < 0 ? "More than this payment" : leftFils === 0 ? "✓ All of it is used" : "Not used yet"}</span>
        <span>{leftFils < 0 ? `${formatFils(-leftFils)} too much` : `${formatFils(leftFils)} left`}</span>
      </div>
      {read.ticked.length && leftFils > 0 ? (
        <label className="text-sm font-bold">What was the other {formatFils(leftFils)} for?
          <input className={input} maxLength={300} name="unused_reason" placeholder={paidOut.kind === "card" ? "e.g. card fee" : "e.g. change not returned"} required />
          <span className="mt-1 block text-xs font-normal text-stone-500">If it paid another bill, tick that bill too.</span>
        </label>
      ) : null}
      {otherVendors.length ? (
        // Keyed, so a tick given for one choice isn't kept for another.
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" key={tickedBills.map((bill) => bill.id).join()}>
          <p className="font-black">The vendors are different</p>
          <p className="mt-1 break-words">
            The payment is for <strong>{vendor!.name}</strong>. You ticked a bill from <strong>{otherVendors.join(" and ")}</strong>. Saving won’t change either one.
          </p>
          <label className="mt-2 flex items-start gap-2 font-bold">
            <input className="mt-0.5 h-5 w-5" name="confirm_vendor" required type="checkbox" />
            Yes, this is right
          </label>
        </div>
      ) : null}
      <p className="text-xs text-stone-500">The shift and its closing report don’t change.</p>
      <FormError message={state.error} />
      <button className="focus-ring justify-self-start rounded-lg bg-leaf px-4 py-2.5 text-sm font-black text-white disabled:opacity-60" disabled={pending || !read.valid || leftFils < 0} type="submit">
        {pending ? "Saving…" : `Use on ${read.ticked.length > 1 ? `${read.ticked.length} bills` : "this bill"}`}
      </button>
    </form>
  );
}

/** Save a paid-out that has no receipt as a bill of the same amount. */
export function SaveAsBillForm({ paidOut, vendor, vendors, categories, supplierMemory }: {
  paidOut: UnbilledPaidOut;
  vendor: Vendor | null;
  vendors: VendorOption[];
  categories: { id: string; name: string }[];
  supplierMemory: SupplierMemory;
}) {
  const [state, onSubmit, pending] = useStickyFormAction(convertPaidOutToExpenseAction, {});
  const [supplier, setSupplier] = useState<VendorChoice>(
    vendor ? { type: "existing", id: vendor.id, name: vendor.name } : { type: "none" }
  );
  const remembered = (choice: VendorChoice) =>
    rememberedFor(supplierMemory, choice, categories.map((category) => category.id))?.categoryId;
  const [categoryId, setCategoryId] = useState(remembered(supplier) ?? "");
  const [categoryTouched, setCategoryTouched] = useState(false);
  return (
    <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={onSubmit}>
      <input name="paid_out_id" type="hidden" value={paidOut.paidOutId} />
      <input name="kind" type="hidden" value={paidOut.kind} />
      <div className="sm:col-span-2">
        <BillVendorField
          choice={supplier}
          onChoose={(choice) => {
            setSupplier(choice);
            if (!categoryTouched) setCategoryId((current) => remembered(choice) ?? current);
          }}
          vendors={vendors}
        />
      </div>
      <label className="text-sm font-bold">Category
        <select
          className={input}
          name="category_id"
          onChange={(event) => { setCategoryId(event.target.value); setCategoryTouched(true); }}
          required
          value={categoryId}
        >
          <option value="">Choose category</option>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select>
      </label>
      <label className="text-sm font-bold">Description
        <input className={input} defaultValue={paidOut.reason.slice(0, 240)} maxLength={240} name="description" />
      </label>
      <p className="text-xs text-stone-500 sm:col-span-2">
        Saved as an approved bill of {formatFils(paidOut.openFils)}, no VAT, paid {paidOut.kind === "card" ? "by card" : "in cash"} on {paidOut.businessDate}.
      </p>
      <FormError message={state.error} />
      <button className="focus-ring justify-self-start rounded-lg bg-leaf px-4 py-2.5 text-sm font-black text-white disabled:opacity-60" disabled={pending} type="submit">
        {pending ? "Saving…" : "Save bill"}
      </button>
    </form>
  );
}

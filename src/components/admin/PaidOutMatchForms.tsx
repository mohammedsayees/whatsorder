"use client";

import Link from "next/link";
import { useState } from "react";

import { convertPaidOutToExpenseAction, linkPaidOutToExpenseAction } from "@/app/admin/finance/paid-outs/actions";
import { BillVendorField } from "@/components/admin/BillVendorField";
import { useStickyFormAction } from "@/components/admin/useStickyFormAction";
import { formatFils } from "@/lib/finance";
import type { PaidOutLinkCandidate, UnbilledPaidOut } from "@/lib/finance-paid-out-data";
import { formatDifference } from "@/lib/finance-paid-outs";
import { rememberedFor, type SupplierMemory, type VendorChoice, type VendorOption } from "@/lib/vendors";

const input = "focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5 text-sm font-normal";
type Vendor = { id: string; name: string };

function FormError({ message }: { message?: string }) {
  return message ? (
    <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-700 sm:col-span-2" role="alert">{message}</p>
  ) : null;
}

/** Match a paid-out to its bill. Bills of the same vendor come first. */
export function LinkBillForm({ paidOut, vendor, candidates }: {
  paidOut: UnbilledPaidOut;
  vendor: Vendor | null;
  candidates: PaidOutLinkCandidate[];
}) {
  const [state, onSubmit, pending] = useStickyFormAction(linkPaidOutToExpenseAction, {});
  const [chosenId, setChosenId] = useState(candidates[0]?.id ?? "");
  if (candidates.length === 0) {
    return (
      <p className="mt-2 text-sm text-stone-500">
        No unlinked bills from the last 120 days. <Link className="font-bold text-leaf" href="/admin/finance">Scan or add the bill</Link> first, then link it here.
      </p>
    );
  }
  const chosen = candidates.find((candidate) => candidate.id === chosenId) ?? candidates[0];
  const differs = chosen.total_fils !== paidOut.amountFils;
  const otherVendor = vendor && chosen.vendor && chosen.vendor.id !== vendor.id ? chosen.vendor : null;
  const same = candidates.filter((candidate) => vendor && candidate.vendor?.id === vendor.id);
  const rest = candidates.filter((candidate) => !same.includes(candidate));
  const options = (rows: PaidOutLinkCandidate[]) => rows.map((candidate) => (
    <option key={candidate.id} value={candidate.id}>
      {formatFils(candidate.total_fils)} · {candidate.incurred_on} · {candidate.supplier_name ? `${candidate.supplier_name} · ` : ""}{candidate.invoice_number ? `invoice ${candidate.invoice_number}` : candidate.description.slice(0, 60)}
      {candidate.status === "draft" ? " (draft)" : ""} · {formatDifference(paidOut.amountFils - candidate.total_fils, formatFils)}
    </option>
  ));
  return (
    <form className="mt-3 grid gap-3" onSubmit={onSubmit}>
      <input name="paid_out_id" type="hidden" value={paidOut.paidOutId} />
      <input name="kind" type="hidden" value={paidOut.kind} />
      <label className="text-sm font-bold">Bill
        <select className={input} name="expense_id" onChange={(event) => setChosenId(event.target.value)} required value={chosen.id}>
          {vendor && same.length ? (
            <>
              <optgroup label={`Bills from ${vendor.name}`}>{options(same)}</optgroup>
              {rest.length ? <optgroup label="Other bills">{options(rest)}</optgroup> : null}
            </>
          ) : options(rest)}
        </select>
      </label>
      {otherVendor ? (
        // Keyed, so a tick given for one bill isn't kept for another.
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" key={`vendor-${chosen.id}`}>
          <p className="font-black">The vendors are different</p>
          <p className="mt-1 break-words">
            The payment is for <strong>{vendor!.name}</strong>. The bill is from <strong>{otherVendor.name}</strong>. Linking won’t change either one.
          </p>
          <label className="mt-2 flex items-start gap-2 font-bold">
            <input className="mt-0.5 h-5 w-5" name="confirm_vendor" required type="checkbox" />
            Yes, this is the right bill
          </label>
        </div>
      ) : null}
      {differs ? (
        <div className="grid gap-2" key={`amount-${chosen.id}`}>
          <label className="flex items-start gap-2 text-sm">
            <input className="mt-1 h-4 w-4" name="confirm_mismatch" required type="checkbox" />
            <span>The amounts differ and I confirm this is the right bill</span>
          </label>
          <label className="text-sm font-bold">Reason for the difference
            <input className={input} maxLength={300} name="mismatch_reason" placeholder={paidOut.kind === "card" ? "e.g. card fee, part paid by bank transfer" : "e.g. supplier rounded down, change not returned"} required />
          </label>
        </div>
      ) : null}
      <p className="text-xs text-stone-500">
        Linking marks the bill as paid {paidOut.kind === "card" ? "by card" : "in cash"} on {paidOut.businessDate}
        {paidOut.amountFils < chosen.total_fils ? ", partly, because the payment is less than the bill" : ""}.
      </p>
      <FormError message={state.error} />
      <button className="focus-ring justify-self-start rounded-lg bg-ink px-4 py-2.5 text-sm font-black text-white disabled:opacity-60" disabled={pending} type="submit">
        {pending ? "Linking…" : "Link bill"}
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
        Saved as an approved bill of {formatFils(paidOut.amountFils)}, no VAT, paid {paidOut.kind === "card" ? "by card" : "in cash"} on {paidOut.businessDate}.
      </p>
      <FormError message={state.error} />
      <button className="focus-ring justify-self-start rounded-lg bg-leaf px-4 py-2.5 text-sm font-black text-white disabled:opacity-60" disabled={pending} type="submit">
        {pending ? "Saving…" : "Save bill"}
      </button>
    </form>
  );
}

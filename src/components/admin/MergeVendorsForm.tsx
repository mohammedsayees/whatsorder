"use client";

import Link from "next/link";

import { mergeVendorsAction, type VendorActionState } from "@/app/admin/shifts/vendors/actions";
import { useStickyFormAction } from "@/components/admin/useStickyFormAction";
import { formatCurrency } from "@/lib/currency";
import type { RestaurantLocalization } from "@/lib/types";

const initialState: VendorActionState = {};

export type MergeVendor = { id: string; name: string; payments: number; amount: number; bills: number; isActive: boolean };

const count = (payments: number) => `${payments} ${payments === 1 ? "payment" : "payments"}`;
const billCount = (bills: number) => `${bills} ${bills === 1 ? "bill" : "bills"}`;

/** Shows which vendor stays and what moves, then merges. */
export function MergeVendorsForm({ duplicate, kept, restaurant }: {
  duplicate: MergeVendor;
  kept: MergeVendor;
  restaurant: Partial<RestaurantLocalization>;
}) {
  const [state, onSubmit, pending] = useStickyFormAction(mergeVendorsAction, initialState);
  const money = (value: number) => formatCurrency(value, restaurant);
  const card = (vendor: MergeVendor, style: string) => (
    <div className={`mt-1 rounded-lg p-4 ${style}`}>
      <p className="break-words font-black">{vendor.name}</p>
      <p className="mt-0.5 text-sm text-stone-600">{count(vendor.payments)} · {money(vendor.amount)}{vendor.bills ? ` · ${billCount(vendor.bills)}` : ""}</p>
    </div>
  );
  return (
    <form className="mt-5" onSubmit={onSubmit}>
      <input name="duplicate_id" type="hidden" value={duplicate.id} />
      <input name="kept_id" type="hidden" value={kept.id} />
      <h2 className="text-sm font-bold text-stone-700">Keep</h2>
      {card(kept, "border-2 border-leaf bg-mint")}
      <h2 className="mt-4 text-sm font-bold text-stone-700">Merge into it</h2>
      {card(duplicate, "border border-stone-200 bg-white")}
      {duplicate.isActive ? (
        <Link
          className="focus-ring mt-3 inline-block py-1 text-sm font-bold text-leaf"
          href={`/admin/shifts/vendors/merge?from=${kept.id}&into=${duplicate.id}`}
          replace
        >
          ⇅ Keep the other one instead
        </Link>
      ) : null}
      <div className="mt-4 space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        <p>
          <strong>{count(duplicate.payments)}, {money(duplicate.amount)},</strong>{duplicate.bills ? <> and <strong>{billCount(duplicate.bills)}</strong></> : null} will move to {kept.name}.
          {" "}“{duplicate.name}” leaves the list, but typing it still finds {kept.name}.
        </p>
        <p className="font-black">This can’t be undone here.</p>
      </div>
      {state.error ? (
        <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700" role="alert">{state.error}</p>
      ) : null}
      <button
        className="focus-ring mt-4 w-full rounded-lg bg-ink px-4 py-3 text-sm font-black text-white disabled:opacity-60"
        disabled={pending}
        type="submit"
      >
        {pending ? "Merging…" : "Merge vendors"}
      </button>
      <Link
        className="focus-ring mt-2 block rounded-lg border border-stone-300 bg-white px-4 py-3 text-center text-sm font-black"
        href={`/admin/shifts/vendors/${duplicate.id}`}
      >
        Cancel
      </Link>
    </form>
  );
}

"use client";

import Link from "next/link";
import { useState } from "react";

import { tidyPaidOutsAction, type VendorActionState } from "@/app/admin/shifts/vendors/actions";
import { useStickyFormAction } from "@/components/admin/useStickyFormAction";
import { VendorPicker } from "@/components/admin/VendorPicker";
import { formatCurrency } from "@/lib/currency";
import { formatRestaurantDate, formatRestaurantShortDateTime } from "@/lib/date-time";
import type { RestaurantLocalization } from "@/lib/types";
import {
  BULK_PAID_OUT_MAX,
  type UntaggedGroup,
  type UntaggedPaidOut,
  type VendorChoice,
  type VendorOption
} from "@/lib/vendors";

const initialState: VendorActionState = {};
const button = "focus-ring rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-black disabled:opacity-60";
const count = (payments: number) => `${payments} ${payments === 1 ? "payment" : "payments"}`;
/** Payments listed before "Show more". */
const FIRST_ROWS = 5;

/**
 * Old payments without a vendor, one row per text. The group in the page
 * address is open, with its payments already loaded.
 */
export function UntaggedPaidOuts({ groups, open, vendors, restaurant, hidden, listHref }: {
  groups: UntaggedGroup[];
  open: { textKey: string; payments: UntaggedPaidOut[] } | null;
  vendors: VendorOption[] | null;
  restaurant: Partial<RestaurantLocalization>;
  /** Showing the texts marked "Not a vendor". */
  hidden: boolean;
  /** This page's address without an open group. */
  listHref: string;
}) {
  // Held here, so the message stays when the saved group leaves the list.
  const [state, onSubmit, pending] = useStickyFormAction(tidyPaidOutsAction, initialState);
  const [submittedKey, setSubmittedKey] = useState<string | null>(null);
  const money = (value: number) => formatCurrency(value, restaurant);
  const date = (value: string) => formatRestaurantDate(value, restaurant);
  const openHref = (key: string) =>
    `${listHref}${listHref.includes("?") ? "&" : "?"}text=${encodeURIComponent(key)}`;

  return (
    <>
      {state.success ? (
        <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-800" role="status">{state.success}</p>
      ) : null}
      <ul className="mt-2 divide-y divide-stone-100">
        {groups.map((group) => {
          const isOpen = open?.textKey === group.textKey && vendors !== null;
          const error = submittedKey === group.textKey && state.error ? (
            <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700" role="alert">{state.error}</p>
          ) : null;
          const heading = (
            <div className="min-w-0">
              <h2 className="break-words font-black">“{group.reason.trim()}”</h2>
              <p className="mt-0.5 text-sm text-stone-600">
                {count(group.payments)} · {money(group.amount)} · {date(group.firstAt)}
                {date(group.firstAt) === date(group.lastAt) ? "" : ` to ${date(group.lastAt)}`}
              </p>
            </div>
          );
          return (
            <li className="py-4" key={group.textKey}>
              {isOpen ? (
                <div className="rounded-lg border-2 border-leaf bg-mint/40 p-4">
                  {heading}
                  <GroupForm
                    cancelHref={listHref}
                    error={error}
                    // A partly saved group comes back with other payments: start again.
                    key={`${open.payments.length}-${open.payments[0]?.id}`}
                    money={money}
                    onSubmit={(event) => {
                      setSubmittedKey(group.textKey);
                      onSubmit(event);
                    }}
                    payments={open.payments}
                    pending={pending}
                    restaurant={restaurant}
                    total={group.payments}
                    vendors={vendors}
                  />
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {heading}
                    <div className="flex flex-wrap gap-2">
                      {!hidden && vendors ? (
                        <Link
                          aria-label={`Choose vendor for ${group.reason}`}
                          className={button}
                          href={openHref(group.textKey)}
                          prefetch={false}
                          scroll={false}
                        >
                          Choose vendor
                        </Link>
                      ) : null}
                      <form
                        onSubmit={(event) => {
                          setSubmittedKey(group.textKey);
                          onSubmit(event);
                        }}
                      >
                        <input name="intent" type="hidden" value={hidden ? "show" : "hide"} />
                        <input name="text" type="hidden" value={group.reason.trim()} />
                        <button
                          aria-label={`${hidden ? "Show again" : "Not a vendor"}: ${group.reason}`}
                          className={button}
                          disabled={pending}
                          type="submit"
                        >
                          {hidden ? "Show again" : "Not a vendor"}
                        </button>
                      </form>
                    </div>
                  </div>
                  {error}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function GroupForm({ payments, total, vendors, restaurant, money, pending, error, cancelHref, onSubmit }: {
  payments: UntaggedPaidOut[];
  /** Payments in the group; more than are listed when over the limit. */
  total: number;
  vendors: VendorOption[];
  restaurant: Partial<RestaurantLocalization>;
  money: (value: number) => string;
  pending: boolean;
  error: React.ReactNode;
  cancelHref: string;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
}) {
  const [choice, setChoice] = useState<VendorChoice>({ type: "none" });
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const ticked = payments.filter((payment) => !unticked.has(payment.id));
  const ids = (kind: UntaggedPaidOut["kind"]) =>
    ticked.filter((payment) => payment.kind === kind).map((payment) => payment.id).join(",");
  const amount = ticked.reduce((sum, payment) => sum + Math.round(payment.amount * 100), 0) / 100;
  const rows = showAll ? payments : payments.slice(0, FIRST_ROWS);

  return (
    <form className="mt-4 grid items-start gap-4 md:grid-cols-2" onSubmit={onSubmit}>
      <input name="intent" type="hidden" value="set" />
      <input name="payee" type="hidden" value="vendor" />
      <input name="cash_ids" type="hidden" value={ids("cash")} />
      <input name="card_ids" type="hidden" value={ids("card")} />
      <div>
        <VendorPicker
          choice={choice}
          newVendorNote="New vendor. Saved with these payments."
          onChoose={setChoice}
          vendors={vendors}
        />
        <p className="mt-3 text-sm">
          {choice.type === "none" ? "Vendor will be set on " : <>Set <strong>{choice.name}</strong> on </>}
          <strong>{count(ticked.length)}, {money(amount)}</strong>.
        </p>
        {total > payments.length ? (
          <p className="mt-1 text-sm text-stone-600">
            These are the newest {BULK_PAID_OUT_MAX}. Save them first, then the rest will show.
          </p>
        ) : null}
        {error}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            className="focus-ring rounded-lg bg-leaf px-4 py-2 text-sm font-black text-white disabled:opacity-60"
            disabled={pending || ticked.length === 0}
            type="submit"
          >
            {pending ? "Saving…" : "Set vendor"}
          </button>
          <Link className={button} href={cancelHref} scroll={false}>Cancel</Link>
        </div>
      </div>
      <fieldset className="min-w-0">
        <legend className="text-sm font-bold text-stone-700">Untick any that don’t belong</legend>
        <ul className="mt-1 max-h-96 divide-y divide-stone-100 overflow-y-auto rounded-lg border border-stone-200 bg-white text-sm">
          {rows.map((payment) => {
            const on = !unticked.has(payment.id);
            return (
              <li key={payment.id}>
                <label className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 ${on ? "" : "text-stone-500"}`}>
                  <input
                    checked={on}
                    className="h-5 w-5 shrink-0 accent-leaf"
                    onChange={() => {
                      const next = new Set(unticked);
                      if (on) next.add(payment.id);
                      else next.delete(payment.id);
                      setUnticked(next);
                    }}
                    type="checkbox"
                  />
                  <span className="min-w-0 flex-1">
                    {formatRestaurantShortDateTime(payment.recordedAt, restaurant)} · {payment.kind === "card" ? "Card" : "Cash"}
                  </span>
                  <span className="font-black">{money(payment.amount)}</span>
                </label>
              </li>
            );
          })}
          {rows.length < payments.length ? (
            <li>
              <button className="focus-ring w-full px-3 py-2.5 text-left font-bold text-leaf" onClick={() => setShowAll(true)} type="button">
                Show {payments.length - rows.length} more
              </button>
            </li>
          ) : null}
        </ul>
      </fieldset>
    </form>
  );
}

"use client";

import { useActionState, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  addShiftCardPaidOutAction,
  addShiftPaidOutAction,
  attachPaidOutReceiptAction,
  addOtherIncomeAction,
  assignUnassignedOrdersAction,
  closeBusinessDayAction,
  closeShiftAction,
  declareCashCountAction,
  openShiftAction,
  recordCashCheckAction,
  setPaidOutVendorAction,
  voidOtherIncomeAction,
  voidShiftCardPaidOutAction,
  voidShiftPaidOutAction,
  type ShiftActionState
} from "@/app/admin/shifts/actions";
import { emptyPayee, PayeeFields, VendorPicker, type PayeeValues } from "@/components/admin/VendorPicker";
import { useStickyFormAction } from "@/components/admin/useStickyFormAction";
import { formatCurrency } from "@/lib/currency";
import type { VendorOption } from "@/lib/vendors";
import {
  denominationsFor,
  denominationTotalMinor,
  maxDenominationCount
} from "@/lib/cash-denominations";
import { manualOtherIncomeCategoryLabels } from "@/lib/business-day";
import { calculateCashDifference } from "@/lib/shift-calculations";
import {
  reconciliationNeedsNote,
  shiftMarketplaceLabels
} from "@/lib/shift-reconciliation";
import type {
  Restaurant,
  ShiftMarketplaceChannel,
  ShiftMarketplaceSale,
  ShiftMarketplaceStatus
} from "@/lib/types";

const initialState: ShiftActionState = {};

/**
 * Opens the report once a close succeeded. A full page load, because an in-app
 * navigation away from the shifts page can sit undrawn (see useStickyFormAction).
 * True while the report is opening, so the close button stays disabled.
 */
function useOpenReport(state: ShiftActionState) {
  const { reportUrl } = state;
  useEffect(() => {
    if (reportUrl) window.location.assign(reportUrl);
  }, [reportUrl]);
  return Boolean(reportUrl);
}

export function CloseBusinessDayButton({ businessDayId }: { businessDayId: string }) {
  const [state, action, pending] = useActionState(closeBusinessDayAction, initialState);
  const opening = useOpenReport(state);
  return (
    <div className="space-y-2">
      <form action={action}>
        <input name="business_day_id" type="hidden" value={businessDayId} />
        <button
          className="focus-ring w-full rounded-lg bg-ink px-4 py-3 font-black text-white disabled:opacity-60"
          disabled={pending || opening}
          type="submit"
        >
          {pending || opening ? "Closing business day…" : "Close business day & create report"}
        </button>
      </form>
      <ActionMessage state={state} />
    </div>
  );
}

function ActionMessage({ state }: { state: ShiftActionState }) {
  if (!state.error && !state.success) {
    return null;
  }

  return (
    <p
      className={`rounded-lg px-3 py-2 text-sm font-bold ${
        state.error
          ? "bg-rose-50 text-rose-700"
          : "bg-emerald-50 text-emerald-800"
      }`}
      role="status"
    >
      {state.error ?? state.success}
    </p>
  );
}

export type AssignableOrderRow = {
  id: string;
  /** Pre-formatted on the server in the restaurant's time zone. */
  completedLabel: string;
  detailLabel: string;
  total: number;
  isCash: boolean;
};

export function AssignUnassignedOrdersForm({
  orders,
  restaurant,
  shiftId
}: {
  orders: AssignableOrderRow[];
  restaurant: Restaurant;
  shiftId: string;
}) {
  const [state, action, pending] = useActionState(
    assignUnassignedOrdersAction,
    initialState
  );
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(orders.map((order) => order.id))
  );
  const chosen = orders.filter((order) => selected.has(order.id));
  const chosenCash = chosen
    .filter((order) => order.isCash)
    .reduce((sum, order) => sum + order.total, 0);

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <form action={action} className="space-y-3">
      <input name="shift_id" type="hidden" value={shiftId} />
      <ul className="max-h-72 divide-y divide-amber-100 overflow-y-auto rounded-lg border border-amber-200 bg-white text-stone-800">
        {orders.map((order) => (
          <li key={order.id}>
            <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm">
              <input
                checked={selected.has(order.id)}
                className="h-4 w-4 shrink-0 accent-amber-900"
                name="order_id"
                onChange={() => toggle(order.id)}
                type="checkbox"
                value={order.id}
              />
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{order.completedLabel}</span>
                <span className="block truncate text-xs text-stone-500">{order.detailLabel}</span>
              </span>
              <span className="shrink-0 font-black">{formatCurrency(order.total, restaurant)}</span>
            </label>
          </li>
        ))}
      </ul>
      <p className="text-xs font-semibold">
        {chosen.length} selected · adds {formatCurrency(chosenCash, restaurant)} to expected cash
      </p>
      <button
        className="focus-ring rounded-lg bg-amber-900 px-3 py-2 text-sm font-black text-white disabled:opacity-60"
        disabled={pending || chosen.length === 0}
        type="submit"
      >
        {pending ? "Assigning…" : `Assign ${chosen.length} to current shift`}
      </button>
      <ActionMessage state={state} />
    </form>
  );
}

export function OpenShiftForm({
  lastCount = null,
  restaurant
}: {
  /** The last closed shift's counted cash; opening cash starts from it. */
  lastCount?: { amount: number; label: string } | null;
  restaurant: Restaurant;
}) {
  const [state, action, pending] = useActionState(
    openShiftAction,
    initialState
  );
  const [openingCash, setOpeningCash] = useState(
    lastCount ? String(lastCount.amount) : ""
  );
  const openingValue = Number(openingCash);
  const openingDifference = lastCount && openingCash.trim() !== "" && Number.isFinite(openingValue)
    ? Math.round((openingValue - lastCount.amount) * 100) / 100
    : 0;
  const needsReason = Math.abs(openingDifference) >= 0.005;

  return (
    <form action={action} className="space-y-4">
      <label className="block text-sm font-bold text-stone-700">
        Shift name
        <input
          className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-3"
          maxLength={80}
          name="shift_name"
          placeholder="Morning shift"
          required
        />
      </label>
      <label className="block text-sm font-bold text-stone-700">
        Opening cash
        <div className="mt-1 flex overflow-hidden rounded-lg border border-stone-200 bg-white">
          <span className="grid place-items-center bg-stone-100 px-3 text-sm font-black text-stone-600">
            {restaurant.currency_code ?? "AED"}
          </span>
          <input
            className="focus-ring min-w-0 flex-1 px-3 py-3"
            min="0"
            name="opening_cash_amount"
            onChange={(event) => setOpeningCash(event.target.value)}
            required
            step="0.01"
            type="number"
            value={openingCash}
          />
        </div>
        {lastCount ? (
          <span className="mt-1 block text-xs font-semibold text-stone-500">
            Last close counted {formatCurrency(lastCount.amount, restaurant)} ({lastCount.label}).
          </span>
        ) : null}
      </label>
      {needsReason ? (
        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950">
          <p className="text-sm font-black">
            {openingDifference > 0 ? "More" : "Less"} than the last count by{" "}
            {formatCurrency(Math.abs(openingDifference), restaurant)}
          </p>
          <p className="text-xs">
            Check for a typing mistake first. If cash really was taken out or added between
            shifts (bank deposit, owner withdrawal, top-up), say so below.
          </p>
          <label className="block text-sm font-bold">
            Reason <span className="font-normal">(required)</span>
            <input
              className="focus-ring mt-1 block w-full rounded-lg border border-amber-300 bg-white px-3 py-2.5"
              maxLength={300}
              minLength={3}
              name="opening_cash_reason"
              placeholder="e.g. Owner took AED 200 for the bank"
              required
            />
          </label>
        </div>
      ) : null}
      <label className="block text-sm font-bold text-stone-700">
        Opening note <span className="font-normal text-stone-500">(optional)</span>
        <textarea
          className="focus-ring mt-1 block min-h-24 w-full rounded-lg border border-stone-200 px-3 py-3"
          maxLength={500}
          name="opening_note"
          placeholder="Any handover note"
        />
      </label>
      <ActionMessage state={state} />
      <button
        className="focus-ring inline-flex w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 py-3 font-black text-white disabled:opacity-60"
        disabled={pending}
        type="submit"
      >
        {pending ? <Loader2 className="animate-spin" size={18} /> : null}
        Open shift
      </button>
    </form>
  );
}

export function PaidOutForm({
  restaurant,
  shiftId,
  vendors,
  kind = "cash"
}: {
  restaurant: Restaurant;
  shiftId: string;
  /** Null: vendors couldn't be loaded, so only a free-text reason is offered. */
  vendors: VendorOption[] | null;
  /** "card": a supplier paid with the business card; never touches the till. */
  kind?: "cash" | "card";
}) {
  const [state, onSubmit, pending] = useStickyFormAction(
    kind === "card" ? addShiftCardPaidOutAction : addShiftPaidOutAction,
    initialState
  );
  // Controlled so the values survive a duplicate warning round-trip (React
  // resets uncontrolled form fields after every action).
  const [amount, setAmount] = useState("");
  const [payee, setPayee] = useState<PayeeValues>(emptyPayee);
  const [handledState, setHandledState] = useState(state);
  if (state !== handledState) {
    setHandledState(state);
    if (state.success) {
      setAmount("");
      setPayee(emptyPayee);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <input name="shift_id" type="hidden" value={shiftId} />
      <label className="block text-sm font-bold text-stone-700">
        Amount
        <input
          className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5"
          min="0.01"
          name="amount"
          onChange={(event) => setAmount(event.target.value)}
          placeholder={restaurant.currency_code ?? "AED"}
          required
          step="0.01"
          type="number"
          value={amount}
        />
      </label>
      {vendors ? (
        <PayeeFields
          onChange={setPayee}
          otherHelp="For anything that isn't a vendor. Pay salary advances from Staff."
          values={payee}
          vendors={vendors}
        />
      ) : (
        <label className="block text-sm font-bold text-stone-700">
          Reason
          <input
            className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5"
            maxLength={300}
            name="reason"
            onChange={(event) => setPayee({ ...payee, reason: event.target.value })}
            placeholder={kind === "card" ? "e.g. meat supplier invoice 1043" : "e.g. emergency milk purchase"}
            required
            value={payee.reason}
          />
        </label>
      )}
      {state.duplicateWarning ? (
        <div className="w-full rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
          <p className="font-bold">{state.duplicateWarning}</p>
          <label className="mt-2 flex items-center gap-2 font-bold">
            <input className="h-4 w-4" name="confirm_duplicate" type="checkbox" />
            Yes, this is a separate payment
          </label>
        </div>
      ) : null}
      <button
        className="focus-ring w-full rounded-lg border border-ink px-4 py-2.5 text-sm font-black disabled:opacity-60"
        disabled={pending}
        type="submit"
      >
        {pending ? "Saving…" : kind === "card" ? "Record card paid-out" : "Record paid-out"}
      </button>
      <ActionMessage state={state} />
    </form>
  );
}

export function PaidOutVendorForm({
  paidOutId,
  vendors,
  hasVendor,
  kind = "cash",
  textLocked = false
}: {
  paidOutId: string;
  vendors: VendorOption[];
  hasVendor: boolean;
  kind?: "cash" | "card";
  /** The recorded text can't change: the shift is closed, or it pays a bill. */
  textLocked?: boolean;
}) {
  const [state, onSubmit, pending] = useStickyFormAction(setPaidOutVendorAction, initialState);
  const [payee, setPayee] = useState<PayeeValues>(emptyPayee);
  const [open, setOpen] = useState(false);
  const [handledState, setHandledState] = useState(state);
  if (state !== handledState) {
    setHandledState(state);
    if (state.success) {
      setPayee(emptyPayee);
      setOpen(false);
    }
  }
  return (
    <details
      className="text-xs open:w-full"
      onToggle={(event) => setOpen(event.currentTarget.open)}
      open={open}
    >
      <summary className="focus-ring cursor-pointer font-bold text-leaf">
        {hasVendor ? "Change vendor" : "Set vendor"}
      </summary>
      <form onSubmit={onSubmit} className="mt-2 space-y-3 rounded-lg border border-stone-200 bg-white p-3">
        <input name="paid_out_id" type="hidden" value={paidOutId} />
        <input name="kind" type="hidden" value={kind} />
        {hasVendor ? (
          <PayeeFields
            onChange={setPayee}
            otherHelp={textLocked
              ? "Removes the vendor. The recorded text stays as it is."
              : "Removes the vendor and records this reason instead."}
            otherNeedsReason={!textLocked}
            values={payee}
            vendors={vendors}
            withNote={false}
          />
        ) : (
          <>
            <input name="payee" type="hidden" value="vendor" />
            <VendorPicker
              choice={payee.choice}
              onChoose={(choice) => setPayee({ ...payee, choice })}
              vendors={vendors}
            />
          </>
        )}
        <button
          className="focus-ring w-full rounded-lg border border-ink px-3 py-2 text-sm font-black disabled:opacity-60"
          disabled={pending}
          type="submit"
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <ActionMessage state={state} />
      </form>
    </details>
  );
}

export function PaidOutReceiptForm({ paidOutId, kind = "cash" }: { paidOutId: string; kind?: "cash" | "card" }) {
  const [state, action, pending] = useActionState(attachPaidOutReceiptAction, initialState);
  if (state.success) {
    return <ActionMessage state={state} />;
  }
  return (
    <details className="mt-2 text-xs">
      <summary className="focus-ring cursor-pointer font-bold text-sky-800">Attach receipt</summary>
      <form action={action} className="mt-2 flex flex-col gap-2 sm:flex-row">
        <input name="paid_out_id" type="hidden" value={paidOutId} />
        <input name="kind" type="hidden" value={kind} />
        <input
          accept="application/pdf,image/jpeg,image/png,image/webp"
          capture="environment"
          className="focus-ring min-w-0 flex-1 rounded-lg border border-stone-200 bg-white px-2 py-2"
          name="receipt"
          required
          type="file"
        />
        <button className="focus-ring rounded-lg border border-sky-300 px-3 py-2 font-black text-sky-800 disabled:opacity-60" disabled={pending} type="submit">{pending ? "Uploading…" : "Upload"}</button>
      </form>
      <p className="mt-1 text-stone-500">Photo or PDF up to 10 MB. It goes privately to Finance for review.</p>
      <ActionMessage state={state} />
    </details>
  );
}

export function VoidPaidOutForm({
  paidOutId,
  shiftId,
  closedShift = false,
  kind = "cash"
}: {
  paidOutId: string;
  shiftId: string;
  closedShift?: boolean;
  kind?: "cash" | "card";
}) {
  const [state, onSubmit, pending] = useStickyFormAction(
    kind === "card" ? voidShiftCardPaidOutAction : voidShiftPaidOutAction,
    initialState
  );
  return (
    <details className="text-xs open:w-full">
      <summary className="focus-ring cursor-pointer font-bold text-rose-700">Void</summary>
      <form onSubmit={onSubmit} className="mt-2 flex flex-col gap-2 sm:flex-row">
        <input name="paid_out_id" type="hidden" value={paidOutId} />
        <input name="shift_id" type="hidden" value={shiftId} />
        <input className="focus-ring min-w-0 flex-1 rounded-lg border border-stone-200 px-2 py-2" maxLength={300} name="reason" placeholder="Reason, e.g. same bill entered twice" required />
        <button className="focus-ring rounded-lg border border-rose-300 px-3 py-2 font-black text-rose-700 disabled:opacity-60" disabled={pending} type="submit">{pending ? "Voiding…" : "Confirm void"}</button>
      </form>
      {closedShift ? (
        <p className="mt-1 text-stone-500">This saves a new version of the close report. Counted cash and notes stay as entered.</p>
      ) : null}
      <ActionMessage state={state} />
    </details>
  );
}

// Money taken without an order. Stored as a shift receipt so the drawer
// reconciles; reports show it as sales.
export function UnbilledSaleForm({
  restaurant,
  shiftId
}: {
  restaurant: Restaurant;
  shiftId: string;
}) {
  const [state, action, pending] = useActionState(addOtherIncomeAction, initialState);
  return (
    <form action={action} className="space-y-3">
      <input name="shift_id" type="hidden" value={shiftId} />
      <input name="category" type="hidden" value="unbilled_sale" />
      <div className="flex flex-wrap gap-3">
        <label className="min-w-[140px] flex-1 text-sm font-bold text-stone-700">
          Amount
          <input className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5" min="0.01" name="amount" required step="0.01" type="number" />
        </label>
        <label className="min-w-[140px] flex-1 text-sm font-bold text-stone-700">
          Paid by
          <select className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5" name="payment_method" required>
            <option value="cash">Cash</option>
            <option value="card">Card</option>
            {restaurant.country_code === "IN" ? <option value="upi">UPI</option> : null}
          </select>
        </label>
      </div>
      <label className="block text-sm font-bold text-stone-700">
        What was sold
        <input className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5" maxLength={300} name="description" placeholder="e.g. 4 karak teas, rush hour, no bill" required />
      </label>
      <ActionMessage state={state} />
      <button className="focus-ring w-full rounded-lg border border-amber-700 px-4 py-2.5 text-sm font-black text-amber-800 disabled:opacity-60" disabled={pending} type="submit">
        {pending ? "Saving…" : "Record unbilled sale"}
      </button>
    </form>
  );
}

export function OtherIncomeForm({
  restaurant,
  shiftId
}: {
  restaurant: Restaurant;
  shiftId: string;
}) {
  const [state, action, pending] = useActionState(addOtherIncomeAction, initialState);
  return (
    <form action={action} className="space-y-3">
      <input name="shift_id" type="hidden" value={shiftId} />
      <div className="flex flex-wrap gap-3">
        <label className="min-w-[160px] flex-1 text-sm font-bold text-stone-700">
          Category
          <select className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5" name="category" required>
            {Object.entries(manualOtherIncomeCategoryLabels).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label className="min-w-[160px] flex-1 text-sm font-bold text-stone-700">
          Payment method
          <select className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5" name="payment_method" required>
            <option value="cash">Cash</option>
            <option value="card">Card</option>
            {restaurant.country_code === "IN" ? <option value="upi">UPI</option> : null}
            <option value="bank_transfer">Bank transfer</option>
            <option value="other">Other</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-3">
        <label className="min-w-[140px] flex-1 text-sm font-bold text-stone-700">
          Amount
          <input className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5" min="0.01" name="amount" required step="0.01" type="number" />
        </label>
        <label className="min-w-[160px] flex-1 text-sm font-bold text-stone-700">
          Reference <span className="font-normal text-stone-500">(optional)</span>
          <input className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5" maxLength={120} name="reference" placeholder="Receipt or buyer reference" />
        </label>
      </div>
      <label className="block text-sm font-bold text-stone-700">
        Description
        <input className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5" maxLength={300} name="description" placeholder="e.g. 35 litres sold to ABC Recycling" required />
      </label>
      <ActionMessage state={state} />
      <button className="focus-ring w-full rounded-lg border border-emerald-700 px-4 py-2.5 text-sm font-black text-emerald-800 disabled:opacity-60" disabled={pending} type="submit">
        {pending ? "Saving…" : "Record other income"}
      </button>
    </form>
  );
}

export function VoidOtherIncomeForm({ entryId, shiftId }: { entryId: string; shiftId: string }) {
  const [state, action, pending] = useActionState(voidOtherIncomeAction, initialState);
  return (
    <details className="mt-2 text-xs">
      <summary className="focus-ring cursor-pointer font-bold text-rose-700">Void incorrect entry</summary>
      <form action={action} className="mt-2 flex flex-col gap-2 sm:flex-row">
        <input name="entry_id" type="hidden" value={entryId} />
        <input name="shift_id" type="hidden" value={shiftId} />
        <input className="focus-ring min-w-0 flex-1 rounded-lg border border-stone-200 px-2 py-2" maxLength={300} name="reason" placeholder="Reason (kept in audit history)" required />
        <button className="focus-ring rounded-lg border border-rose-300 px-3 py-2 font-black text-rose-700 disabled:opacity-60" disabled={pending} type="submit">{pending ? "Voiding…" : "Confirm void"}</button>
      </form>
      <ActionMessage state={state} />
    </details>
  );
}

function inputDifference(value: string, expected: number) {
  const amount = Number(value);
  return value !== "" && Number.isFinite(amount)
    ? calculateCashDifference(amount, expected)
    : null;
}

function DifferencePreview({
  difference,
  restaurant
}: {
  difference: number | null;
  restaurant: Restaurant;
}) {
  if (difference === null) {
    return null;
  }

  return (
    <div
      className={`rounded-lg p-3 ${
        difference === 0
          ? "bg-emerald-50 text-emerald-800"
          : "bg-amber-50 text-amber-900"
      }`}
    >
      <p className="text-xs font-bold uppercase tracking-wide">Difference</p>
      <p className="mt-1 text-xl font-black">
        {formatCurrency(difference, restaurant)}
      </p>
    </div>
  );
}

function MarketplaceReconciliationField({
  channel,
  initialSale
}: {
  channel: ShiftMarketplaceChannel;
  initialSale?: ShiftMarketplaceSale;
}) {
  const [status, setStatus] = useState<ShiftMarketplaceStatus | "">(
    initialSale?.status ?? ""
  );
  const label = shiftMarketplaceLabels[channel];

  return (
    <fieldset className="rounded-lg border border-stone-200 p-3">
      <legend className="px-1 text-sm font-black">{label}</legend>
      <label className="block text-xs font-bold text-stone-600">
        Report status
        <select
          className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-sm"
          name={`marketplace_${channel}_status`}
          onChange={(event) => setStatus(event.target.value as ShiftMarketplaceStatus | "")}
          required
          value={status}
        >
          <option value="">Choose…</option>
          <option value="entered">Enter report total</option>
          <option value="zero">Confirm zero sales</option>
          <option value="unavailable">Report unavailable</option>
        </select>
      </label>
      {status === "entered" ? (
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="text-xs font-bold text-stone-600">
            Orders <span className="font-normal text-stone-500">(optional)</span>
            <input
              className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5 text-sm"
              defaultValue={initialSale?.order_count ?? ""}
              inputMode="numeric"
              min="0"
              name={`marketplace_${channel}_order_count`}
              step="1"
              type="number"
            />
          </label>
          <label className="text-xs font-bold text-stone-600">
            Gross sales
            <input
              className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5 text-sm"
              defaultValue={initialSale?.gross_sales ?? ""}
              min="0"
              name={`marketplace_${channel}_gross_sales`}
              required
              step="0.01"
              type="number"
            />
          </label>
        </div>
      ) : null}
      {status === "zero" ? (
        <p className="mt-3 rounded-lg bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-600">
          You are confirming the {label} report shows no sales for this shift.
        </p>
      ) : null}
      {status === "unavailable" ? (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
          The shift can still close. The report will flag this total as unverified.
        </p>
      ) : null}
      {status ? (
        <label className="mt-3 block text-xs font-bold text-stone-600">
          Note <span className="font-normal text-stone-500">(optional)</span>
          <input
            className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5 text-sm"
            defaultValue={initialSale?.note ?? ""}
            maxLength={200}
            name={`marketplace_${channel}_note`}
            placeholder={status === "unavailable" ? "e.g. portal was offline" : ""}
          />
        </label>
      ) : null}
    </fieldset>
  );
}

export function MarketplaceReconciliationFields({
  channels,
  initialSales = []
}: {
  channels: ShiftMarketplaceChannel[];
  initialSales?: ShiftMarketplaceSale[];
}) {
  return (
    <div className="space-y-3">
      {channels.map((channel) => (
        <MarketplaceReconciliationField
          channel={channel}
          initialSale={initialSales.find((sale) => sale.channel === channel)}
          key={channel}
        />
      ))}
    </div>
  );
}

function ActiveOrdersWarning({ count, action }: { count: number; action: string }) {
  if (count === 0) {
    return null;
  }

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
      <p className="font-black">
        Resolve {count} active order{count === 1 ? "" : "s"} before {action}
      </p>
      <p className="mt-1 text-xs font-semibold">
        Complete or cancel every pending order, then refresh this page.
      </p>
    </div>
  );
}

/**
 * Counted-cash input with an optional notes-and-coins breakdown. In breakdown
 * mode the total is calculated and posted as cash_counted_amount, and the
 * counts are posted as cash_denominations (checked again on the server).
 */
function CashCountInput({
  onChange,
  restaurant,
  value
}: {
  onChange: (value: string) => void;
  restaurant: Restaurant;
  value: string;
}) {
  const denominations = denominationsFor(restaurant.currency_code);
  const [byDenomination, setByDenomination] = useState(false);
  const [counts, setCounts] = useState<Record<number, string>>({});

  const rows = denominations.map((denomination) => {
    const raw = counts[denomination.minor] ?? "";
    const count = Number(raw);
    return {
      ...denomination,
      raw,
      count: raw !== "" && Number.isInteger(count) && count >= 0 ? count : 0,
      invalid: raw !== "" && !(Number.isInteger(count) && count >= 0 && count <= maxDenominationCount)
    };
  });
  const totalMinor = denominationTotalMinor(rows);
  const anyInvalid = rows.some((row) => row.invalid);

  function updateCount(minor: number, next: string) {
    const updated = { ...counts, [minor]: next };
    setCounts(updated);
    const total = denominationTotalMinor(denominations.map((denomination) => {
      const count = Number(updated[denomination.minor] ?? "");
      return {
        minor: denomination.minor,
        count: Number.isInteger(count) && count >= 0 ? count : 0
      };
    }));
    onChange(String(total / 100));
  }

  function toggle() {
    if (byDenomination) {
      setByDenomination(false);
      setCounts({});
      onChange("");
    } else {
      setByDenomination(true);
      onChange("0");
    }
  }

  return (
    <div className="space-y-2">
      {byDenomination ? (
        <div className="text-sm font-bold text-stone-700">
          Cash counted
          <input name="cash_counted_amount" type="hidden" value={String(totalMinor / 100)} />
          <input
            name="cash_denominations"
            type="hidden"
            value={JSON.stringify(rows.filter((row) => row.count > 0)
              .map((row) => ({ minor: row.minor, count: row.count })))}
          />
          <div className="mt-1 rounded-lg border border-stone-200">
            <div className="grid grid-cols-[minmax(0,1.5fr)_4rem_minmax(0,1fr)] gap-2 border-b border-stone-100 px-3 py-2 text-xs font-bold uppercase tracking-wide text-stone-500">
              <span>Note / coin</span>
              <span>Count</span>
              <span className="text-right">Amount</span>
            </div>
            {rows.map((row) => (
              <label
                className="grid grid-cols-[minmax(0,1.5fr)_4rem_minmax(0,1fr)] items-center gap-2 px-3 py-1.5"
                key={row.minor}
              >
                <span className="font-black">
                  {formatCurrency(row.minor / 100, restaurant)}
                  <span className="ml-1 text-xs font-semibold text-stone-500">{row.kind}</span>
                </span>
                <input
                  aria-invalid={row.invalid}
                  aria-label={`Number of ${formatCurrency(row.minor / 100, restaurant)} ${row.kind}s`}
                  className={`focus-ring w-full rounded-lg border px-2 py-1.5 text-right ${row.invalid ? "border-rose-400 bg-rose-50" : "border-stone-200"}`}
                  inputMode="numeric"
                  min="0"
                  onChange={(event) => updateCount(row.minor, event.target.value)}
                  placeholder="0"
                  step="1"
                  type="number"
                  value={row.raw}
                />
                <span className="text-right text-stone-600">
                  {row.count > 0 ? formatCurrency((row.minor * row.count) / 100, restaurant) : "—"}
                </span>
              </label>
            ))}
            <div className="flex justify-between border-t border-stone-200 px-3 py-2">
              <span>Total</span>
              <span className="text-lg font-black">{formatCurrency(totalMinor / 100, restaurant)}</span>
            </div>
          </div>
          {anyInvalid ? (
            <p className="mt-1 text-xs font-bold text-rose-700">Enter whole numbers of notes and coins.</p>
          ) : null}
        </div>
      ) : (
        <label className="block text-sm font-bold text-stone-700">
          Cash counted
          <input
            className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-3"
            min="0"
            name="cash_counted_amount"
            onChange={(event) => onChange(event.target.value)}
            required
            step="0.01"
            type="number"
            value={value}
          />
        </label>
      )}
      <button
        className="focus-ring text-xs font-black text-leaf underline underline-offset-2"
        onClick={toggle}
        type="button"
      >
        {byDenomination ? "Enter the total instead" : "Count by notes & coins"}
      </button>
    </div>
  );
}

/** A manager's drawer count during the shift. Saved for good; the shift stays open. */
export function CashCheckForm({
  restaurant,
  shiftId
}: {
  restaurant: Restaurant;
  shiftId: string;
}) {
  const [state, onSubmit, pending] = useStickyFormAction(recordCashCheckAction, initialState);
  const [cashCounted, setCashCounted] = useState("");
  const [note, setNote] = useState("");
  const [savedCount, setSavedCount] = useState(0);
  const [handledState, setHandledState] = useState(state);
  if (state !== handledState) {
    setHandledState(state);
    if (state.success) {
      setCashCounted("");
      setNote("");
      setSavedCount(savedCount + 1);
    }
  }

  return (
    <form className="space-y-4" onSubmit={onSubmit}>
      <input name="shift_id" type="hidden" value={shiftId} />
      {/* The key also clears the notes-and-coins counts after a save. */}
      <CashCountInput
        key={savedCount}
        onChange={setCashCounted}
        restaurant={restaurant}
        value={cashCounted}
      />
      <label className="block text-sm font-bold text-stone-700">
        Note <span className="font-normal text-stone-500">(optional)</span>
        <input
          className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5"
          maxLength={300}
          name="note"
          onChange={(event) => setNote(event.target.value)}
          placeholder="e.g. handover to evening cashier"
          value={note}
        />
      </label>
      <button
        className="focus-ring w-full rounded-lg border border-ink px-4 py-2.5 text-sm font-black disabled:opacity-60"
        disabled={pending || cashCounted.trim() === ""}
        type="submit"
      >
        {pending ? "Saving…" : "Save cash check"}
      </button>
      <ActionMessage state={state} />
    </form>
  );
}

// Count first, step 1. Expected cash is not on this page until the count is locked,
// unless someone typed the cash passcode.
export function DeclareCashCountForm({
  activeOrderCount,
  restaurant,
  shiftId
}: {
  activeOrderCount: number;
  restaurant: Restaurant;
  shiftId: string;
}) {
  const [state, onSubmit, pending] = useStickyFormAction(declareCashCountAction, initialState);
  const [cashCounted, setCashCounted] = useState("");

  return (
    <form className="space-y-4" onSubmit={onSubmit}>
      <input name="shift_id" type="hidden" value={shiftId} />
      <ActiveOrdersWarning action="counting" count={activeOrderCount} />
      <div className="rounded-lg bg-stone-100 p-3 text-sm text-stone-700">
        <p className="font-black">Step 1 of 2: count the cash drawer</p>
        <p className="mt-1 text-xs leading-5">
          Count every note and coin in the drawer and enter the total. Once locked, the
          count can&apos;t be changed. You&apos;ll then see the expected amount and finish
          closing.
        </p>
      </div>
      <CashCountInput onChange={setCashCounted} restaurant={restaurant} value={cashCounted} />
      <label className="flex items-start gap-2 text-sm font-semibold text-stone-700">
        <input className="mt-1" name="confirm_count" required type="checkbox" />
        I have counted the whole drawer. This count can&apos;t be changed.
      </label>
      <ActionMessage state={state} />
      <button
        className="focus-ring inline-flex w-full items-center justify-center gap-2 rounded-lg bg-leaf px-4 py-3 font-black text-white disabled:opacity-60"
        disabled={pending || activeOrderCount > 0 || cashCounted.trim() === ""}
        type="submit"
      >
        {pending ? <Loader2 className="animate-spin" size={18} /> : null}
        {pending ? "Locking count…" : "Lock cash count"}
      </button>
    </form>
  );
}

export function CloseShiftForm({
  activeOrderCount,
  declaredCash = null,
  expectedCard,
  expectedCash,
  expectedUpi,
  marketplaceChannels,
  restaurant,
  shiftId
}: {
  activeOrderCount: number;
  /** Locked blind count; when set, the cash field is fixed to it. */
  declaredCash?: number | null;
  expectedCard: number;
  expectedCash: number;
  expectedUpi: number;
  marketplaceChannels: ShiftMarketplaceChannel[];
  restaurant: Restaurant;
  shiftId: string;
}) {
  const [state, action, pending] = useActionState(
    closeShiftAction,
    initialState
  );
  const opening = useOpenReport(state);
  const [cashCounted, setCashCounted] = useState(
    declaredCash === null ? "" : String(declaredCash)
  );
  const [cardTerminalTotal, setCardTerminalTotal] = useState("");
  const [upiReportedTotal, setUpiReportedTotal] = useState("");
  const [closingNote, setClosingNote] = useState("");
  const cashDifference = inputDifference(cashCounted, expectedCash);
  const cardDifference = inputDifference(cardTerminalTotal, expectedCard);
  const upiDifference = restaurant.country_code === "IN"
    ? inputDifference(upiReportedTotal, expectedUpi)
    : null;
  const noteRequired = reconciliationNeedsNote([
    cashDifference,
    cardDifference,
    upiDifference
  ]);
  const submitDisabled =
    pending ||
    opening ||
    activeOrderCount > 0 ||
    (noteRequired && closingNote.trim() === "");

  return (
    <form action={action} className="space-y-4">
      <input name="shift_id" type="hidden" value={shiftId} />
      <ActiveOrdersWarning action="closing" count={activeOrderCount} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
        <div className="rounded-lg bg-stone-100 p-3">
          <p className="text-xs font-bold uppercase tracking-wide text-stone-500">
            Expected cash
          </p>
          <p className="mt-1 text-2xl font-black">{formatCurrency(expectedCash, restaurant)}</p>
        </div>
        <div className="rounded-lg bg-stone-100 p-3">
          <p className="text-xs font-bold uppercase tracking-wide text-stone-500">
            Expected card receipts
          </p>
          <p className="mt-1 text-2xl font-black">{formatCurrency(expectedCard, restaurant)}</p>
        </div>
      </div>
      {/* One column on wide screens: the form is then a third of the page, too
          narrow for the notes-and-coins table beside another field. */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
        <div className="min-w-0 space-y-2">
          {declaredCash === null ? (
            <CashCountInput onChange={setCashCounted} restaurant={restaurant} value={cashCounted} />
          ) : (
            <div className="text-sm font-bold text-stone-700">
              Cash counted <span className="font-normal text-stone-500">(locked)</span>
              <input name="cash_counted_amount" type="hidden" value={String(declaredCash)} />
              <p className="mt-1 rounded-lg border border-stone-200 bg-stone-50 px-3 py-3 font-black">
                {formatCurrency(declaredCash, restaurant)}
              </p>
            </div>
          )}
          <DifferencePreview difference={cashDifference} restaurant={restaurant} />
        </div>
        <div className="min-w-0 space-y-2">
          <label className="block text-sm font-bold text-stone-700">
            Card terminal total
            <input
              className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-3"
              min="0"
              name="card_terminal_total"
              onChange={(event) => setCardTerminalTotal(event.target.value)}
              required
              step="0.01"
              type="number"
              value={cardTerminalTotal}
            />
          </label>
          <DifferencePreview difference={cardDifference} restaurant={restaurant} />
        </div>
      </div>
      {restaurant.country_code === "IN" ? (
        <div className="space-y-2">
          <div className="rounded-lg bg-stone-100 p-3">
            <p className="text-xs font-bold uppercase tracking-wide text-stone-500">
              Expected UPI receipts
            </p>
            <p className="mt-1 text-2xl font-black">
              {formatCurrency(expectedUpi, restaurant)}
            </p>
          </div>
          <label className="block text-sm font-bold text-stone-700">
            UPI app / QR report total
            <input
              className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-3"
              min="0"
              name="upi_reported_total"
              onChange={(event) => setUpiReportedTotal(event.target.value)}
              required
              step="0.01"
              type="number"
              value={upiReportedTotal}
            />
          </label>
          <DifferencePreview difference={upiDifference} restaurant={restaurant} />
        </div>
      ) : null}
      {marketplaceChannels.length > 0 ? (
        <div>
          <h3 className="text-sm font-black">Delivery platform totals</h3>
          <p className="mt-1 text-xs leading-5 text-stone-500">
            Use each platform&apos;s shift report. If it is offline, mark it unavailable;
            this will be clearly flagged without blocking closure.
          </p>
          <div className="mt-3">
            <MarketplaceReconciliationFields channels={marketplaceChannels} />
          </div>
        </div>
      ) : null}
      <label className="block text-sm font-bold text-stone-700">
        Closing note{" "}
        <span className="font-normal text-stone-500">
          {noteRequired ? "(required)" : "(optional)"}
        </span>
        <textarea
          className={`focus-ring mt-1 block min-h-24 w-full rounded-lg border px-3 py-3 ${
            noteRequired && closingNote.trim() === ""
              ? "border-amber-400 bg-amber-50"
              : "border-stone-200"
          }`}
          maxLength={500}
          name="closing_note"
          onChange={(event) => setClosingNote(event.target.value)}
          value={closingNote}
        />
      </label>
      {noteRequired ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900">
          Explain every cash, card or UPI shortage/excess before closing.
        </p>
      ) : null}
      <ActionMessage state={state} />
      <button
        className="focus-ring inline-flex w-full items-center justify-center gap-2 rounded-lg bg-leaf px-4 py-3 font-black text-white disabled:opacity-60"
        disabled={submitDisabled}
        type="submit"
      >
        {pending || opening ? <Loader2 className="animate-spin" size={18} /> : null}
        Close shift
      </button>
    </form>
  );
}

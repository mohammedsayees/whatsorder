"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import {
  decideAdvanceAction,
  markAdvanceGivenAction,
  recordAdvanceAction,
  recordRepaymentAction,
  saveAdvanceLimitAction,
  type AdvanceFormState
} from "@/app/admin/staff/advances/actions";
import { ADVANCE_PAYMENT_LABELS, ADVANCE_PAYMENT_METHODS } from "@/lib/staff-advances";

const initialState: AdvanceFormState = {};

const inputClass = "focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-2 py-1.5 text-sm font-semibold";
const buttonClass =
  "focus-ring inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-black disabled:opacity-60";

function Feedback({ state }: { state: AdvanceFormState }) {
  return (
    <>
      {state.error ? (
        <p className="text-xs font-semibold text-rose-700" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.success ? (
        <p className="text-xs font-semibold text-leaf" role="status">
          {state.success}
        </p>
      ) : null}
      {state.warning ? (
        <p className="text-xs font-semibold text-amber-800" role="status">
          {state.warning}{" "}
          {state.manualWhatsAppUrl ? (
            <a className="underline" href={state.manualWhatsAppUrl} rel="noreferrer" target="_blank">
              Open WhatsApp
            </a>
          ) : null}
        </p>
      ) : null}
    </>
  );
}

function OverLimitBox() {
  return (
    <label className="flex items-center gap-2 text-xs font-bold text-stone-600">
      <input name="over_limit" type="checkbox" /> Above the limit (only if you mean to)
    </label>
  );
}

function PaymentFields({ today, hasOpenShift }: { today: string; hasOpenShift: boolean }) {
  return (
    <>
      <label className="text-xs font-bold text-stone-600">
        Paid by
        <select className={inputClass} defaultValue={hasOpenShift ? "cash_till" : "bank_transfer"} name="payment_method">
          {ADVANCE_PAYMENT_METHODS.map((method) => (
            <option disabled={method === "cash_till" && !hasOpenShift} key={method} value={method}>
              {ADVANCE_PAYMENT_LABELS[method]}
              {method === "cash_till" && !hasOpenShift ? " (no open shift)" : ""}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs font-bold text-stone-600">
        Date given
        <input className={inputClass} defaultValue={today} max={today} name="paid_on" required type="date" />
      </label>
    </>
  );
}

/** Approve (optionally a different amount) or reject a request. */
export function AdvanceDecisionForm({ advanceId, amount }: { advanceId: string; amount: string }) {
  const [state, formAction, pending] = useActionState(decideAdvanceAction, initialState);
  if (state.success) return <Feedback state={state} />;
  return (
    <form action={formAction} className="grid gap-2">
      <input name="advance_id" type="hidden" value={advanceId} />
      <div className="grid grid-cols-[8rem_1fr] gap-2">
        <label className="text-xs font-bold text-stone-600">
          Amount to approve
          <input className={inputClass} defaultValue={amount} inputMode="decimal" min={0.01} name="amount" step="0.01" type="number" />
        </label>
        <label className="text-xs font-bold text-stone-600">
          Note to staff (optional)
          <input className={inputClass} maxLength={300} name="note" />
        </label>
      </div>
      <div className="flex gap-2">
        <button className={`${buttonClass} bg-leaf text-white`} disabled={pending} name="decision" type="submit" value="approve">
          {pending ? <Loader2 className="animate-spin" size={14} /> : null} Approve
        </button>
        <button
          className={`${buttonClass} border border-stone-200 bg-white text-rose-700`}
          disabled={pending}
          name="decision"
          type="submit"
          value="reject"
        >
          Don&apos;t approve
        </button>
      </div>
      <OverLimitBox />
      <Feedback state={state} />
    </form>
  );
}

/** The approved advance was handed over. */
export function MarkAdvanceGivenForm({ advanceId, today, hasOpenShift }: { advanceId: string; today: string; hasOpenShift: boolean }) {
  const [state, formAction, pending] = useActionState(markAdvanceGivenAction, initialState);
  if (state.success) return <Feedback state={state} />;
  return (
    <form action={formAction} className="grid gap-2">
      <input name="advance_id" type="hidden" value={advanceId} />
      <div className="grid grid-cols-2 gap-2">
        <PaymentFields hasOpenShift={hasOpenShift} today={today} />
      </div>
      <button className={`${buttonClass} bg-leaf text-white`} disabled={pending} type="submit">
        {pending ? <Loader2 className="animate-spin" size={14} /> : null} Mark as given
      </button>
      <Feedback state={state} />
    </form>
  );
}

/** Record an advance that was already given. */
export function RecordAdvanceForm({
  staff,
  today,
  hasOpenShift
}: {
  staff: Array<{ id: string; full_name: string }>;
  today: string;
  hasOpenShift: boolean;
}) {
  const [state, formAction, pending] = useActionState(recordAdvanceAction, initialState);
  return (
    <form action={formAction} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      <label className="text-xs font-bold text-stone-600">
        Staff member
        <select className={inputClass} name="staff_id" required>
          <option value="">Choose…</option>
          {staff.map((member) => (
            <option key={member.id} value={member.id}>
              {member.full_name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs font-bold text-stone-600">
        Amount
        <input className={inputClass} inputMode="decimal" min={0.01} name="amount" required step="0.01" type="number" />
      </label>
      <label className="text-xs font-bold text-stone-600">
        Reason (optional)
        <input className={inputClass} maxLength={300} name="reason" />
      </label>
      <PaymentFields hasOpenShift={hasOpenShift} today={today} />
      <div className="flex flex-col justify-end gap-2">
        <OverLimitBox />
        <button className={`${buttonClass} w-full bg-leaf text-white`} disabled={pending} type="submit">
          {pending ? <Loader2 className="animate-spin" size={14} /> : null} Record advance
        </button>
      </div>
      <div className="sm:col-span-2 lg:col-span-3">
        <Feedback state={state} />
      </div>
    </form>
  );
}

/** Money paid back outside payroll, or written off. */
export function AdvanceRepaymentForm({ staffId, owed }: { staffId: string; owed: string }) {
  const [state, formAction, pending] = useActionState(recordRepaymentAction, initialState);
  return (
    <form action={formAction} className="grid gap-2 sm:grid-cols-[8rem_10rem_1fr_auto]">
      <input name="staff_id" type="hidden" value={staffId} />
      <label className="text-xs font-bold text-stone-600">
        Amount
        <input className={inputClass} defaultValue={owed} inputMode="decimal" min={0.01} name="amount" required step="0.01" type="number" />
      </label>
      <label className="text-xs font-bold text-stone-600">
        Type
        <select className={inputClass} defaultValue="cash" name="source">
          <option value="cash">Paid back in cash</option>
          <option value="write_off">Write off</option>
        </select>
      </label>
      <label className="text-xs font-bold text-stone-600">
        Note
        <input className={inputClass} maxLength={300} name="note" required />
      </label>
      <div className="flex items-end">
        <button className={`${buttonClass} border border-stone-200 bg-white`} disabled={pending} type="submit">
          {pending ? <Loader2 className="animate-spin" size={14} /> : null} Save
        </button>
      </div>
      <div className="sm:col-span-4">
        <Feedback state={state} />
      </div>
    </form>
  );
}

/** Owner: the advance limit as a percent of monthly salary. */
export function AdvanceLimitForm({ percent }: { percent: number | null }) {
  const [state, formAction, pending] = useActionState(saveAdvanceLimitAction, initialState);
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2">
      <label className="text-xs font-bold text-stone-600">
        Limit (% of monthly salary)
        <input
          className={`${inputClass} w-32`}
          defaultValue={percent ?? ""}
          max={100}
          min={5}
          name="limit_percent"
          placeholder="No limit"
          type="number"
        />
      </label>
      <button className={`${buttonClass} bg-leaf text-white`} disabled={pending} type="submit">
        {pending ? <Loader2 className="animate-spin" size={14} /> : null} Save limit
      </button>
      <div className="w-full">
        <Feedback state={state} />
      </div>
    </form>
  );
}

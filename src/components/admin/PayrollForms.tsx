"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import {
  addPayslipLineAction,
  finalizePayrollAction,
  markPayrollPaidAction,
  preparePayrollAction,
  recalculatePayrollAction,
  type PayrollFormState
} from "@/app/admin/staff/payroll/actions";

const initialState: PayrollFormState = {};
const inputClass = "focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-2 py-1.5 text-sm font-semibold";
const buttonClass =
  "focus-ring inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-black disabled:opacity-60";

function Feedback({ state }: { state: PayrollFormState }) {
  return (
    <>
      {state.error ? (
        <p className="text-sm font-semibold text-rose-700" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.success ? (
        <p className="text-sm font-semibold text-leaf" role="status">
          {state.success}
        </p>
      ) : null}
      {state.manual?.length ? (
        <div className="text-sm">
          <p className="font-semibold text-amber-800">WhatsApp couldn&apos;t reach these people. Send it yourself:</p>
          <ul className="mt-1 flex flex-wrap gap-2">
            {state.manual.map((entry) => (
              <li key={entry.url}>
                <a className="font-bold text-leaf underline" href={entry.url} rel="noreferrer" target="_blank">
                  {entry.name}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}

export function PreparePayrollForm({ month, label }: { month: string; label: string }) {
  const [state, formAction, pending] = useActionState(preparePayrollAction, initialState);
  return (
    <form action={formAction} className="grid gap-2">
      <input name="month" type="hidden" value={month} />
      <button className={`${buttonClass} bg-leaf text-white`} disabled={pending} type="submit">
        {pending ? <Loader2 className="animate-spin" size={14} /> : null} Prepare payroll for {label}
      </button>
      <Feedback state={state} />
    </form>
  );
}

export function DraftPayrollForms({ runId }: { runId: string }) {
  const [recalcState, recalcAction, recalcPending] = useActionState(recalculatePayrollAction, initialState);
  const [finalState, finalAction, finalPending] = useActionState(finalizePayrollAction, initialState);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <form action={recalcAction}>
          <input name="run_id" type="hidden" value={runId} />
          <button className={`${buttonClass} border border-stone-200 bg-white`} disabled={recalcPending} type="submit">
            {recalcPending ? <Loader2 className="animate-spin" size={14} /> : null} Recalculate
          </button>
        </form>
        <form action={finalAction} className="flex flex-wrap items-center gap-3">
          <input name="run_id" type="hidden" value={runId} />
          <button className={`${buttonClass} bg-leaf text-white`} disabled={finalPending} type="submit">
            {finalPending ? <Loader2 className="animate-spin" size={14} /> : null} Finalise payroll
          </button>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input defaultChecked name="notify" type="checkbox" /> Tell staff on WhatsApp
          </label>
        </form>
      </div>
      <Feedback state={recalcState} />
      <Feedback state={finalState} />
    </div>
  );
}

export function MarkPaidForm({ runId, today }: { runId: string; today: string }) {
  const [state, formAction, pending] = useActionState(markPayrollPaidAction, initialState);
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2">
      <input name="run_id" type="hidden" value={runId} />
      <label className="text-xs font-bold text-stone-600">
        Paid on
        <input className={inputClass} defaultValue={today} max={today} name="paid_on" required type="date" />
      </label>
      <button className={`${buttonClass} bg-stone-900 text-white`} disabled={pending} type="submit">
        {pending ? <Loader2 className="animate-spin" size={14} /> : null} Mark as paid
      </button>
      <Feedback state={state} />
    </form>
  );
}

export function PayslipLineForm({ payslipId }: { payslipId: string }) {
  const [state, formAction, pending] = useActionState(addPayslipLineAction, initialState);
  return (
    <form action={formAction} className="grid gap-2 sm:grid-cols-[9rem_1fr_8rem_auto] sm:items-end">
      <input name="payslip_id" type="hidden" value={payslipId} />
      <label className="text-xs font-bold text-stone-600">
        Type
        <select className={inputClass} name="type">
          <option value="earning">Addition</option>
          <option value="deduction">Deduction</option>
        </select>
      </label>
      <label className="text-xs font-bold text-stone-600">
        Description
        <input className={inputClass} maxLength={80} name="label" placeholder="Overtime, bonus, salary advance…" required />
      </label>
      <label className="text-xs font-bold text-stone-600">
        Amount
        <input className={inputClass} inputMode="decimal" name="amount" required />
      </label>
      <button className={`${buttonClass} border border-stone-200 bg-white`} disabled={pending} type="submit">
        {pending ? <Loader2 className="animate-spin" size={14} /> : null} Add
      </button>
      <div className="sm:col-span-4">
        <Feedback state={state} />
      </div>
    </form>
  );
}

"use client";

import { useActionState, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  addLeaveAdjustmentAction,
  decideLeaveAction,
  recordLeaveAction,
  type LeaveFormState
} from "@/app/admin/staff/leave/actions";
import { LEAVE_TYPES, LEAVE_TYPE_LABELS } from "@/lib/staff-leave";

const initialState: LeaveFormState = {};

const inputClass = "focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-2 py-1.5 text-sm font-semibold";
const buttonClass =
  "focus-ring inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-black disabled:opacity-60";

function Feedback({ state }: { state: LeaveFormState }) {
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

/** Approve (optionally counting fewer days) or reject a pending request. */
export function LeaveDecisionForm({ requestId, days }: { requestId: string; days: number }) {
  const [state, formAction, pending] = useActionState(decideLeaveAction, initialState);
  if (state.success) return <Feedback state={state} />;
  return (
    <form action={formAction} className="grid gap-2">
      <input name="request_id" type="hidden" value={requestId} />
      <div className="grid grid-cols-[6rem_1fr] gap-2">
        <label className="text-xs font-bold text-stone-600">
          Days counted
          <input className={inputClass} defaultValue={days} max={days} min={0.5} name="days" step={0.5} type="number" />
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
      <Feedback state={state} />
    </form>
  );
}

type StaffOption = { id: string; full_name: string };

function StaffSelect({ staff }: { staff: StaffOption[] }) {
  return (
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
  );
}

/** Record leave for someone (approved straight away). */
export function RecordLeaveForm({ staff, today }: { staff: StaffOption[]; today: string }) {
  const [state, formAction, pending] = useActionState(recordLeaveAction, initialState);
  const [start, setStart] = useState(today);
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-2">
      <StaffSelect staff={staff} />
      <label className="text-xs font-bold text-stone-600">
        Type
        <select className={inputClass} defaultValue="sick" name="leave_type">
          {LEAVE_TYPES.map((type) => (
            <option key={type} value={type}>
              {LEAVE_TYPE_LABELS[type]}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs font-bold text-stone-600">
        First day
        <input className={inputClass} name="start_date" onChange={(event) => setStart(event.target.value)} required type="date" value={start} />
      </label>
      <label className="text-xs font-bold text-stone-600">
        Last day
        <input className={inputClass} min={start} name="end_date" type="date" />
      </label>
      <label className="text-xs font-bold text-stone-600">
        Days counted (optional)
        <input className={inputClass} min={0.5} name="days" placeholder="All days" step={0.5} type="number" />
      </label>
      <label className="text-xs font-bold text-stone-600">
        Reason (optional)
        <input className={inputClass} maxLength={500} name="reason" />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button className={`${buttonClass} bg-leaf text-white`} disabled={pending} type="submit">
          {pending ? <Loader2 className="animate-spin" size={14} /> : null} Record leave
        </button>
        <Feedback state={state} />
      </div>
    </form>
  );
}

/** Add or remove annual leave days (opening balance, carry-forward, corrections). */
export function LeaveAdjustmentForm({ staff }: { staff: StaffOption[] }) {
  const [state, formAction, pending] = useActionState(addLeaveAdjustmentAction, initialState);
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-[1fr_7rem_1fr_auto] sm:items-end">
      <StaffSelect staff={staff} />
      <label className="text-xs font-bold text-stone-600">
        Days (+ / −)
        <input className={inputClass} name="days" placeholder="e.g. 12" required step={0.5} type="number" />
      </label>
      <label className="text-xs font-bold text-stone-600">
        Reason
        <input className={inputClass} maxLength={300} name="reason" placeholder="Opening balance" required />
      </label>
      <button className={`${buttonClass} border border-stone-200 bg-white`} disabled={pending} type="submit">
        {pending ? <Loader2 className="animate-spin" size={14} /> : null} Save
      </button>
      <div className="sm:col-span-4">
        <Feedback state={state} />
      </div>
    </form>
  );
}

"use client";

import { useActionState, useState } from "react";
import { Check, Inbox, Loader2, Send, X } from "lucide-react";
import {
  decideClockRequestFromStaffPageAction,
  decideLeaveFromStaffPageAction,
  type TeamDecisionState
} from "@/app/staff/[token]/team-decision-actions";

export type TeamLeaveItem = {
  id: string;
  staffName: string;
  /** e.g. "Annual leave · 10 Dec – 12 Dec" */
  heading: string;
  daysLabel: string;
  days: number;
  maxDays: number;
  reason: string | null;
};

export type TeamClockItem = {
  id: string;
  staffName: string;
  /** e.g. "Clock in at 9:05 AM" */
  heading: string;
  /** e.g. "Outside the cafe (about 240 m away)" */
  location: string;
  note: string | null;
};

const initial: TeamDecisionState = {};
const buttonClass =
  "focus-ring inline-flex items-center justify-center gap-1 rounded-lg px-3 py-2 text-sm font-black disabled:opacity-60";
const inputClass = "focus-ring mt-1 block w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm";

function Outcome({ state }: { state: TeamDecisionState }) {
  if (state.error) {
    return (
      <p className="mt-2 text-xs font-semibold text-rose-700" role="alert">
        {state.error}
      </p>
    );
  }
  if (!state.success) return null;
  return (
    <div className="mt-2 text-xs" role="status">
      <p className="font-bold text-leaf">{state.success}</p>
      {state.warning ? <p className="mt-1 font-semibold text-amber-800">{state.warning}</p> : null}
      {state.manualWhatsAppUrl ? (
        <a
          className={`${buttonClass} mt-1 bg-leaf text-white`}
          href={state.manualWhatsAppUrl}
          rel="noopener noreferrer"
          target="_blank"
        >
          <Send size={14} /> Send on WhatsApp
        </a>
      ) : null}
    </div>
  );
}

function DecisionButtons({ pending }: { pending: boolean }) {
  return (
    <div className="mt-2 flex gap-2">
      <button className={`${buttonClass} bg-leaf text-white`} disabled={pending} name="decision" type="submit" value="approve">
        {pending ? <Loader2 className="animate-spin" size={14} /> : <Check size={14} />} Approve
      </button>
      <button
        className={`${buttonClass} border border-stone-200 bg-white text-rose-700`}
        disabled={pending}
        name="decision"
        type="submit"
        value="reject"
      >
        <X size={14} /> Reject
      </button>
    </div>
  );
}

function LeaveRow({ token, item }: { token: string; item: TeamLeaveItem }) {
  const [state, formAction, pending] = useActionState(decideLeaveFromStaffPageAction, initial);
  const [open, setOpen] = useState(false);
  const done = Boolean(state.success);
  return (
    <li className="py-3">
      <p className="font-black">{item.staffName}</p>
      <p className="text-sm">
        {item.heading} · <span className="font-bold">{item.daysLabel}</span>
      </p>
      {item.reason ? <p className="mt-0.5 text-xs text-stone-600">“{item.reason}”</p> : null}
      {done ? null : (
        <form action={formAction}>
          <input name="token" type="hidden" value={token} />
          <input name="request_id" type="hidden" value={item.id} />
          {open ? (
            <div className="mt-2 grid grid-cols-3 gap-2">
              <label className="col-span-1 text-xs font-bold text-stone-700">
                Days counted
                <input
                  className={inputClass}
                  defaultValue={item.days}
                  inputMode="decimal"
                  max={item.maxDays}
                  min={0.5}
                  name="days"
                  step={0.5}
                  type="number"
                />
              </label>
              <label className="col-span-2 text-xs font-bold text-stone-700">
                Note to them (optional)
                <input className={inputClass} maxLength={300} name="note" />
              </label>
            </div>
          ) : (
            <button className="focus-ring mt-1 text-xs font-bold text-stone-500 underline" onClick={() => setOpen(true)} type="button">
              Change days or add a note
            </button>
          )}
          <DecisionButtons pending={pending} />
        </form>
      )}
      <Outcome state={state} />
    </li>
  );
}

function ClockRow({ token, item }: { token: string; item: TeamClockItem }) {
  const [state, formAction, pending] = useActionState(decideClockRequestFromStaffPageAction, initial);
  return (
    <li className="py-3">
      <p className="font-black">{item.staffName}</p>
      <p className="text-sm">{item.heading}</p>
      <p className="text-xs text-stone-600">{item.location}</p>
      {item.note ? <p className="mt-0.5 text-xs text-stone-600">“{item.note}”</p> : null}
      {state.success ? null : (
        <form action={formAction}>
          <input name="token" type="hidden" value={token} />
          <input name="request_id" type="hidden" value={item.id} />
          <DecisionButtons pending={pending} />
        </form>
      )}
      <Outcome state={state} />
    </li>
  );
}

/** Staff page of a linked owner or manager: leave and clock requests waiting for a decision. */
export function TeamRequestsCard({
  token,
  leave,
  clock
}: {
  token: string;
  leave: TeamLeaveItem[];
  clock: TeamClockItem[];
}) {
  if (leave.length === 0 && clock.length === 0) return null;
  return (
    <section aria-label="Waiting for you" className="mt-4 rounded-lg border border-amber-200 bg-white p-4 shadow-sm">
      <h2 className="flex items-center gap-2 font-black">
        <Inbox size={18} /> Waiting for you
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-black text-amber-900">{leave.length + clock.length}</span>
      </h2>
      {clock.length > 0 ? (
        <>
          <p className="mt-2 text-xs font-black uppercase text-stone-500">Clock requests</p>
          <ul className="divide-y divide-stone-100">
            {clock.map((item) => (
              <ClockRow item={item} key={item.id} token={token} />
            ))}
          </ul>
        </>
      ) : null}
      {leave.length > 0 ? (
        <>
          <p className="mt-2 text-xs font-black uppercase text-stone-500">Leave requests</p>
          <ul className="divide-y divide-stone-100">
            {leave.map((item) => (
              <LeaveRow item={item} key={item.id} token={token} />
            ))}
          </ul>
        </>
      ) : null}
      <p className="mt-2 text-xs text-stone-500">Approving here is the same as in the dashboard. Advances stay in the dashboard for now.</p>
    </section>
  );
}

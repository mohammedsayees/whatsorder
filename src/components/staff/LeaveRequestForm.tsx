"use client";

import { useActionState, useState } from "react";
import { Loader2 } from "lucide-react";
import { requestLeaveAction, type StaffLeaveState } from "@/app/staff/[token]/leave-actions";
import { LEAVE_TYPES, LEAVE_TYPE_LABELS } from "@/lib/staff-leave";

const initialState: StaffLeaveState = {};
const inputClass = "focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2 text-base font-semibold";

export function LeaveRequestForm({ token, today }: { token: string; today: string }) {
  const [state, formAction, pending] = useActionState(requestLeaveAction, initialState);
  // The form stays open until a request succeeds (errors show inside it).
  const [openedWith, setOpenedWith] = useState<StaffLeaveState | null>(null);
  const [start, setStart] = useState(today);
  const open = openedWith !== null && (state === openedWith || !state.success);

  if (!open) {
    return (
      <>
        {state.success ? (
          <p className="mt-3 rounded-lg bg-mint p-3 text-sm font-bold text-leaf" role="status">
            {state.success}
          </p>
        ) : null}
        <button
          className="focus-ring mt-3 w-full rounded-lg border border-leaf px-4 py-2.5 font-black text-leaf"
          onClick={() => setOpenedWith(state)}
          type="button"
        >
          Request leave
        </button>
      </>
    );
  }

  return (
    <form action={formAction} className="mt-3 grid gap-3">
      <input name="token" type="hidden" value={token} />
      <label className="text-sm font-bold">
        Type of leave
        <select className={inputClass} defaultValue="annual" name="leave_type">
          {LEAVE_TYPES.map((type) => (
            <option key={type} value={type}>
              {LEAVE_TYPE_LABELS[type]}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-bold">
          First day
          <input className={inputClass} name="start_date" onChange={(event) => setStart(event.target.value)} required type="date" value={start} />
        </label>
        <label className="text-sm font-bold">
          Last day
          <input className={inputClass} defaultValue={start} min={start} name="end_date" required type="date" />
        </label>
      </div>
      <label className="text-sm font-bold">
        Reason (optional)
        <textarea className={inputClass} maxLength={500} name="reason" rows={2} />
      </label>
      {state.error ? (
        <p className="text-sm font-semibold text-rose-700" role="alert">
          {state.error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <button className="focus-ring flex-1 rounded-lg bg-leaf px-4 py-2.5 font-black text-white disabled:opacity-60" disabled={pending} type="submit">
          {pending ? <Loader2 className="mx-auto animate-spin" size={18} /> : "Send request"}
        </button>
        <button className="focus-ring rounded-lg border border-stone-200 px-4 py-2.5 font-bold" onClick={() => setOpenedWith(null)} type="button">
          Close
        </button>
      </div>
    </form>
  );
}

"use client";

import { useActionState, useState } from "react";
import { Loader2 } from "lucide-react";
import { requestAdvanceAction, type StaffAdvanceState } from "@/app/staff/[token]/advance-actions";

const initialState: StaffAdvanceState = {};
const inputClass = "focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2 text-base font-semibold";

export function AdvanceRequestForm({ token, currency }: { token: string; currency: string }) {
  const [state, formAction, pending] = useActionState(requestAdvanceAction, initialState);
  // The form stays open until a request succeeds (errors show inside it).
  const [openedWith, setOpenedWith] = useState<StaffAdvanceState | null>(null);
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
          Ask for an advance
        </button>
      </>
    );
  }

  return (
    <form action={formAction} className="mt-3 grid gap-3">
      <input name="token" type="hidden" value={token} />
      <label className="text-sm font-bold">
        Amount ({currency})
        <input className={inputClass} inputMode="decimal" min={1} name="amount" required step="0.01" type="number" />
      </label>
      <label className="text-sm font-bold">
        Reason
        <textarea className={inputClass} maxLength={300} name="reason" required rows={2} />
      </label>
      <p className="text-xs text-stone-500">If approved, it is taken from your next salary.</p>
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

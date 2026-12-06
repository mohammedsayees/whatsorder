"use client";

import { useActionState } from "react";
import { Loader2, Smartphone } from "lucide-react";
import { activateStaffLinkAction, type ActivateStaffLinkState } from "@/app/staff/[token]/actions";

const initialState: ActivateStaffLinkState = {};

export function ActivateStaffLink({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState(activateStaffLinkAction, initialState);

  return (
    <form action={formAction} className="mt-6">
      <input name="token" type="hidden" value={token} />
      <button
        className="focus-ring inline-flex w-full items-center justify-center gap-2 rounded-lg bg-leaf px-4 py-3 text-base font-black text-white disabled:opacity-60"
        disabled={pending}
        type="submit"
      >
        {pending ? <Loader2 className="animate-spin" size={18} /> : <Smartphone size={18} />}
        This is my phone – open my page
      </button>
      {state.error ? (
        <p className="mt-3 text-sm font-semibold text-rose-700" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}

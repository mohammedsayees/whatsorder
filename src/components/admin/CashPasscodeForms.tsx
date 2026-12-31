"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { EyeOff, Loader2, Lock } from "lucide-react";
import {
  saveCashPasscodeAction,
  type CashPasscodeFormState
} from "@/app/admin/settings/cash-passcode-actions";
import { useStickyFormAction } from "@/components/admin/useStickyFormAction";

const noState: CashPasscodeFormState = {};

async function changeReveal(init: RequestInit): Promise<CashPasscodeFormState> {
  try {
    const response = await fetch("/admin/shifts/cash-reveal", init);
    return (await response.json()) as CashPasscodeFormState;
  } catch {
    return { error: "Could not reach the server. Check the connection and try again." };
  }
}

const showCash = (_previous: CashPasscodeFormState, formData: FormData) =>
  changeReveal({
    body: JSON.stringify({ passcode: String(formData.get("passcode") ?? "") }),
    headers: { "Content-Type": "application/json" },
    method: "POST"
  });
const hideCash = () => changeReveal({ method: "DELETE" });

const passcodeInput = {
  autoComplete: "new-password",
  className:
    "focus-ring mt-1 block w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5",
  inputMode: "numeric" as const,
  maxLength: 6,
  pattern: "[0-9]{4,6}",
  required: true,
  title: "4 to 6 digits",
  type: "password"
};

/** Types the passcode to show expected cash on this device for a few minutes. */
export function CashRevealForm({ minutes }: { minutes: number }) {
  const [state, onSubmit, pending] = useStickyFormAction(showCash, noState);
  const [passcode, setPasscode] = useState("");
  const [handledState, setHandledState] = useState(state);
  if (state !== handledState) {
    setHandledState(state);
    setPasscode("");
  }

  return (
    <form className="mt-3" onSubmit={onSubmit}>
      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1 text-sm font-bold text-stone-700">
          Passcode
          <input
            {...passcodeInput}
            name="passcode"
            onChange={(event) => setPasscode(event.target.value)}
            value={passcode}
          />
        </label>
        <button
          className="focus-ring inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg bg-ink px-4 text-sm font-black text-white disabled:opacity-60"
          disabled={pending}
          type="submit"
        >
          {pending ? <Loader2 className="animate-spin" size={16} /> : <Lock size={16} />}
          Show
        </button>
      </div>
      {state.error ? (
        <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700" role="alert">
          {state.error}
        </p>
      ) : null}
      <p className="mt-2 text-xs text-stone-500">
        Shows the figures on this device for {minutes} minutes.
      </p>
    </form>
  );
}

// When the current reveal ends on this device's clock. Kept outside the
// component so going back to a remembered page can't start the time again.
let current = { until: 0, endsAt: 0 };

/** Counts down a reveal, then refreshes until the server has hidden the figures. */
export function CashRevealTimer({ remainingMs, until }: { remainingMs: number; until: number }) {
  const router = useRouter();
  const [state, onSubmit, pending] = useStickyFormAction(hideCash, noState);
  const [secondsLeft, setSecondsLeft] = useState(Math.ceil(remainingMs / 1000));

  useEffect(() => {
    // The time left comes from the server: a till's clock may be wrong.
    if (current.until !== until) current = { until, endsAt: Date.now() + remainingMs };
    const { endsAt } = current;
    let lastRefresh = 0;
    const tick = () => {
      const left = endsAt - Date.now();
      setSecondsLeft(Math.max(0, Math.ceil(left / 1000)));
      if (left <= 0 && Date.now() - lastRefresh >= 3000) {
        lastRefresh = Date.now();
        router.refresh();
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
    // remainingMs only matters the first time a reveal is seen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, until]);

  return (
    <form className="mt-3 flex flex-wrap items-center gap-3" onSubmit={onSubmit}>
      <button
        className="focus-ring inline-flex items-center gap-2 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm font-black text-emerald-900 disabled:opacity-60"
        disabled={pending}
        type="submit"
      >
        <EyeOff size={16} />
        Hide now
      </button>
      <span className="text-xs font-semibold text-emerald-800">
        Hides in {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}
      </span>
      {state.error ? <span className="text-xs font-bold text-rose-700">{state.error}</span> : null}
    </form>
  );
}

/** Settings: set, change or remove the passcode. Owners and admins only. */
export function CashPasscodeSettings({ isSet }: { isSet: boolean }) {
  const [state, onSubmit, pending] = useStickyFormAction(saveCashPasscodeAction, noState);
  const [forgot, setForgot] = useState(false);
  const [handledState, setHandledState] = useState(state);
  const [savedCount, setSavedCount] = useState(0);
  if (state !== handledState) {
    setHandledState(state);
    if (state.success) {
      setForgot(false);
      setSavedCount(savedCount + 1);
    }
  }

  return (
    <section
      className="scroll-mt-4 rounded-lg border border-stone-200 bg-white p-5 shadow-sm"
      id="cash-passcode"
    >
      <h2 className="text-lg font-black">Expected cash passcode</h2>
      <p className="mt-2 max-w-3xl text-sm text-stone-600">
        Hides expected cash, cash orders and sales totals of the open shift on every login,
        including managers and owners, until this passcode is typed. Everyone then counts and
        locks the drawer before closing a shift; the difference is shown after that.
      </p>
      <p className="mt-2 text-sm font-bold">
        {isSet ? "A passcode is set." : "No passcode is set."}
      </p>
      {/* The key empties the boxes after a save. */}
      <form className="mt-4 grid max-w-2xl gap-4" key={savedCount} onSubmit={onSubmit}>
        {isSet ? (
          <div>
            {forgot ? (
              <label className="block text-sm font-bold text-stone-700">
                Your login password
                <input
                  autoComplete="current-password"
                  className={passcodeInput.className}
                  name="login_password"
                  required
                  type="password"
                />
              </label>
            ) : (
              <label className="block text-sm font-bold text-stone-700">
                Current passcode
                <input {...passcodeInput} name="current_passcode" />
              </label>
            )}
            <label className="mt-2 flex items-center gap-2 text-sm font-semibold text-stone-600">
              <input
                checked={forgot}
                name="forgot"
                onChange={(event) => setForgot(event.target.checked)}
                type="checkbox"
              />
              Forgot it? Use my login password
            </label>
          </div>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-bold text-stone-700">
            {isSet ? "New passcode" : "Passcode"}
            <input {...passcodeInput} name="passcode" />
            <span className="mt-1 block text-xs font-normal text-stone-500">
              4 to 6 digits. Not 1111 or 1234.
            </span>
          </label>
          <label className="block text-sm font-bold text-stone-700">
            Type it again
            <input {...passcodeInput} name="passcode_confirm" />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="focus-ring rounded-lg bg-leaf px-4 py-2.5 text-sm font-black text-white disabled:opacity-60"
            disabled={pending}
            type="submit"
          >
            {pending ? "Saving…" : isSet ? "Change passcode" : "Set passcode"}
          </button>
          {isSet ? (
            <button
              className="focus-ring rounded-lg border border-stone-200 px-4 py-2.5 text-sm font-black text-stone-700 disabled:opacity-60"
              disabled={pending}
              formNoValidate
              name="remove"
              type="submit"
              value="1"
            >
              Remove passcode
            </button>
          ) : null}
        </div>
        {state.error || state.success ? (
          <p
            className={`rounded-lg px-3 py-2 text-sm font-bold ${
              state.error ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-800"
            }`}
            role="status"
          >
            {state.error ?? state.success}
          </p>
        ) : null}
      </form>
    </section>
  );
}

"use client";

import { startTransition, useActionState, useState } from "react";
import { Clock, Loader2, LogIn, LogOut } from "lucide-react";
import { clockAction, type ClockState } from "@/app/staff/[token]/clock-actions";

const initialState: ClockState = {};

/**
 * Clock in/out. Asks the phone for its location once, at the tap, then sends
 * the punch; if location is refused or times out the punch still goes through
 * (and is flagged for the manager).
 */
export function ClockCard({
  token,
  clockedInSince,
  todayRoster
}: {
  token: string;
  /** Local time text, e.g. "7:02 AM", when clocked in. */
  clockedInSince: string | null;
  todayRoster: string | null;
}) {
  const [state, formAction, pending] = useActionState(clockAction, initialState);
  const [locating, setLocating] = useState(false);
  const busy = locating || pending;
  const intent = clockedInSince ? "out" : "in";

  function punch() {
    const data = new FormData();
    data.set("token", token);
    data.set("intent", intent);
    const send = (position?: GeolocationPosition) => {
      if (position) {
        data.set("latitude", String(position.coords.latitude));
        data.set("longitude", String(position.coords.longitude));
        data.set("accuracy", String(position.coords.accuracy));
      }
      setLocating(false);
      startTransition(() => formAction(data));
    };
    setLocating(true);
    if (!("geolocation" in navigator)) {
      send();
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => send(position),
      () => send(),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  return (
    <section className="mt-6 rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
      <h2 className="flex items-center gap-2 font-black">
        <Clock size={18} /> {clockedInSince ? `Clocked in since ${clockedInSince}` : "Not clocked in"}
      </h2>
      <p className="mt-1 text-sm text-stone-600">{todayRoster ? `Today: ${todayRoster}` : "No shift on your roster today."}</p>
      <button
        className={`focus-ring mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-4 text-lg font-black text-white disabled:opacity-60 ${
          clockedInSince ? "bg-stone-900" : "bg-leaf"
        }`}
        disabled={busy}
        onClick={punch}
        type="button"
      >
        {busy ? <Loader2 className="animate-spin" size={20} /> : clockedInSince ? <LogOut size={20} /> : <LogIn size={20} />}
        {locating ? "Checking location…" : clockedInSince ? "Clock out" : "Clock in"}
      </button>
      <p className="mt-2 text-xs text-stone-500">Your location is checked once when you tap, to confirm you&apos;re at work.</p>
      {state.error ? (
        <p className="mt-3 text-sm font-semibold text-rose-700" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.success ? (
        <p className="mt-3 text-sm font-semibold text-leaf" role="status">
          {state.success}
        </p>
      ) : null}
      {state.warning ? (
        <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs font-semibold text-amber-900">{state.warning}</p>
      ) : null}
    </section>
  );
}

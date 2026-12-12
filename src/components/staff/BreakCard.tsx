"use client";

import { useActionState, useState } from "react";
import { Bike, Coffee, Loader2, ShoppingBag, Undo2 } from "lucide-react";
import { endBreakAction, startBreakAction, type BreakState } from "@/app/staff/[token]/break-actions";
import { BREAK_REASON_MAX, ERRAND_REASONS, type BreakKind } from "@/lib/staff-breaks";

const initialState: BreakState = {};

const buttonClass =
  "focus-ring inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-3 text-sm font-black disabled:opacity-60";

const KIND_ICON = { break: Coffee, errand: ShoppingBag, delivery: Bike } as const;

function awayTitle(kind: BreakKind, reason: string | null) {
  if (kind === "break") return "On break";
  const detail = reason ? `: ${reason}` : "";
  return kind === "errand" ? `Out on errand${detail}` : `Out for delivery${detail}`;
}

/**
 * While clocked in: start a break, go out on an errand or out for a
 * delivery, then "I'm back". The shift keeps running (breaks are paid); the
 * owner's WhatsApp group sees who is away. Deliveries tapped on the rider
 * page are posted automatically, so riders don't need this for those.
 */
export function BreakCard({
  token,
  current,
  isRider = false
}: {
  token: string;
  /** Linked to a rider: their delivery taps are posted for them. */
  isRider?: boolean;
  /** The open break, with local times already formatted. */
  current: { kind: BreakKind; reason: string | null; since: string; allowanceMinutes: number; backBy: string } | null;
}) {
  const [startState, startAction, starting] = useActionState(startBreakAction, initialState);
  const [endState, endAction, ending] = useActionState(endBreakAction, initialState);
  const [going, setGoing] = useState<"errand" | "delivery" | null>(null);
  const [reason, setReason] = useState("");
  const [dismissed, setDismissed] = useState<BreakState | null>(null);
  const busy = starting || ending;
  const confirm = dismissed === startState ? undefined : startState.confirmAlone;

  function choose(kind: "errand" | "delivery" | null) {
    setGoing(kind);
    setReason("");
  }

  if (current) {
    const Icon = KIND_ICON[current.kind];
    return (
      <section className="mt-4 rounded-lg border-2 border-amber-300 bg-amber-50 p-4 shadow-sm" aria-label="Away from the cafe">
        <h2 className="flex items-center gap-2 font-black text-amber-950">
          <Icon size={18} />
          {awayTitle(current.kind, current.reason)} since {current.since}
        </h2>
        {current.allowanceMinutes > 0 ? (
          <p className="mt-1 text-sm font-semibold text-amber-900">Please be back by {current.backBy}.</p>
        ) : (
          <p className="mt-1 text-sm font-semibold text-amber-900">Your rostered break time is used up for this shift.</p>
        )}
        <form action={endAction} className="mt-3">
          <input name="token" type="hidden" value={token} />
          <button className={`${buttonClass} w-full bg-leaf py-4 text-lg text-white`} disabled={busy} type="submit">
            {ending ? <Loader2 className="animate-spin" size={18} /> : <Undo2 size={18} />} I&apos;m back
          </button>
        </form>
        {endState.error ? (
          <p className="mt-2 text-sm font-semibold text-rose-700" role="alert">
            {endState.error}
          </p>
        ) : null}
      </section>
    );
  }

  return (
    <section className="mt-4 rounded-lg border border-stone-200 bg-white p-4 shadow-sm" aria-label="Breaks">
      <h2 className="font-black">Stepping away?</h2>
      <p className="mt-1 text-xs text-stone-500">
        Your shift keeps running. The team group sees who is away so the counter is never left without anyone knowing.
      </p>

      {endState.success ? (
        <p className="mt-2 text-sm font-semibold text-leaf" role="status">
          {endState.success}
        </p>
      ) : null}

      {confirm ? (
        <form action={startAction} className="mt-3 grid gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
          <p className="text-sm font-black text-amber-950">{confirm.warning}</p>
          <input name="token" type="hidden" value={token} />
          <input name="kind" type="hidden" value={confirm.kind} />
          <input name="reason" type="hidden" value={confirm.reason ?? ""} />
          <input name="confirm_alone" type="hidden" value="yes" />
          <button className={`${buttonClass} bg-stone-900 text-white`} disabled={busy} type="submit">
            {starting ? <Loader2 className="animate-spin" size={16} /> : null}
            {confirm.kind === "break" ? "Go on break anyway" : "Go out anyway"}
          </button>
          <button
            className={`${buttonClass} border border-stone-300 bg-white`}
            disabled={busy}
            onClick={() => setDismissed(startState)}
            type="button"
          >
            Stay at the counter
          </button>
        </form>
      ) : going ? (
        <form action={startAction} className="mt-3 grid gap-2">
          <input name="token" type="hidden" value={token} />
          <input name="kind" type="hidden" value={going} />
          <p className="text-sm font-bold">
            {going === "errand" ? "Where are you going?" : "Where are you delivering? (optional)"}
          </p>
          {going === "errand" ? (
            <div className="flex flex-wrap gap-2">
              {ERRAND_REASONS.map((option) => (
                <button
                  className={`focus-ring rounded-full border px-3 py-1.5 text-xs font-bold ${
                    reason === option ? "border-leaf bg-mint text-leaf" : "border-stone-200 bg-white"
                  }`}
                  key={option}
                  onClick={() => setReason(option)}
                  type="button"
                >
                  {option}
                </button>
              ))}
            </div>
          ) : null}
          <input
            className="focus-ring rounded-lg border border-stone-200 px-2 py-2 text-sm"
            maxLength={BREAK_REASON_MAX}
            name="reason"
            onChange={(event) => setReason(event.target.value)}
            placeholder={going === "errand" ? "Or type it, e.g. Gas cylinder refill" : "e.g. Al Nahda, order for Ahmed"}
            value={reason}
          />
          <div className="flex gap-2">
            <button
              className={`${buttonClass} bg-stone-900 text-white`}
              disabled={busy || (going === "errand" && reason.trim().length < 2)}
              type="submit"
            >
              {starting ? (
                <Loader2 className="animate-spin" size={16} />
              ) : going === "errand" ? (
                <ShoppingBag size={16} />
              ) : (
                <Bike size={16} />
              )}{" "}
              Go out
            </button>
            <button
              className={`${buttonClass} flex-none border border-stone-300 bg-white`}
              disabled={busy}
              onClick={() => choose(null)}
              type="button"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-3 grid grid-cols-3 gap-2">
          <form action={startAction} className="flex">
            <input name="token" type="hidden" value={token} />
            <input name="kind" type="hidden" value="break" />
            <button className={`${buttonClass} flex-col border border-stone-900 bg-white px-2`} disabled={busy} type="submit">
              {starting ? <Loader2 className="animate-spin" size={18} /> : <Coffee size={18} />} Start break
            </button>
          </form>
          <button
            className={`${buttonClass} flex-col border border-stone-300 bg-white px-2`}
            disabled={busy}
            onClick={() => choose("errand")}
            type="button"
          >
            <ShoppingBag size={18} /> Out on errand
          </button>
          <button
            className={`${buttonClass} flex-col border border-stone-300 bg-white px-2`}
            disabled={busy}
            onClick={() => choose("delivery")}
            type="button"
          >
            <Bike size={18} /> Out for delivery
          </button>
        </div>
      )}

      {startState.error ? (
        <p className="mt-2 text-sm font-semibold text-rose-700" role="alert">
          {startState.error}
        </p>
      ) : null}
      {isRider ? (
        <p className="mt-2 text-xs text-stone-500">
          Orders you take out from your rider page are shared automatically. Use “Out for delivery” for anything else.
        </p>
      ) : null}
    </section>
  );
}

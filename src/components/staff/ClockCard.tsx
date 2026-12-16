"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { AlertTriangle, Clock, Loader2, LogIn, LogOut, MapPinOff } from "lucide-react";
import {
  cancelClockRequestAction,
  clockAction,
  clockOutEarlierAction,
  requestClockAction,
  type ClockRequestState,
  type ClockState
} from "@/app/staff/[token]/clock-actions";
import { tickChecklistItemAction } from "@/app/staff/[token]/checklist-actions";
import { ChecklistCover } from "@/components/staff/ChecklistCover";
import { ShiftChecklist, type TickClock } from "@/components/staff/ShiftChecklist";
import {
  CHECKLIST_SKIP_REASON_MAX,
  missedCount,
  type ChecklistView,
  type SessionChecklists
} from "@/lib/staff-checklist";
import { formatDuration } from "@/lib/staff-roster";

const initialState: ClockState = {};
const initialRequestState: ClockRequestState = {};
const NO_CHECKLISTS: ChecklistView[] = [];
const NO_TAKEABLE: SessionChecklists["takeable"] = [];
const NO_COVERED: SessionChecklists["coveredByOthers"] = [];

/** Browsers inside chat/social apps often can't share location. */
const IN_APP_BROWSER = /WhatsApp|FBAN|FBAV|Instagram|Line\//i;

type Position = { latitude: string; longitude: string; accuracy: string } | null;

/** The open shift, for the clock-out check. */
export type OpenShift = {
  clockInAt: string;
  /** The shift started on an earlier day than today. */
  otherDay: boolean;
  /** Open longer than a shift can be: almost surely a forgotten clock-out. */
  stale: boolean;
  /** Bounds for "I left at…", as datetime-local values in restaurant time. */
  leftEarliest: string;
  leftLatest: string;
};

function workedSoFar(clockInAt: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(clockInAt)) / 60_000));
  return formatDuration(minutes);
}

/**
 * Clock in/out. Asks the phone for its location once, at the tap, then sends
 * the punch. When the restaurant requires being at the cafe and the punch is
 * refused, the person can ask a manager to approve it instead. While clocked
 * in, shows the shift's opening and closing checklists; clocking out with duties left undone asks
 * for a reason but never blocks the punch.
 *
 * Clocking out always asks "Clock out now?" first, showing when they clocked
 * in, so a tap meant for "clock in" can't end a shift by mistake. Someone who
 * forgot to clock out (shift open 16h+) is asked when they left instead.
 */
export function ClockCard({
  token,
  clockedInSince,
  todayRoster,
  locationRequired,
  pendingRequest,
  rejectedRequest,
  openShift = null,
  autoClockedOut = null,
  checklists = NO_CHECKLISTS,
  takeable = NO_TAKEABLE,
  coveredByOthers = NO_COVERED,
  tickClock
}: {
  token: string;
  /** Local time text, e.g. "7:02 AM" (or "14 Dec, 7:02 AM" from an earlier day), when clocked in. */
  clockedInSince: string | null;
  openShift?: OpenShift | null;
  /** Their last shift was closed automatically at its rostered end: the notice to show. */
  autoClockedOut?: string | null;
  todayRoster: string | null;
  locationRequired: boolean;
  pendingRequest: { id: string; intent: "in" | "out"; time: string } | null;
  /** A request a manager rejected today. */
  rejectedRequest: { intent: "in" | "out"; time: string } | null;
  /** Checklists of today's shift, while clocked in. */
  checklists?: ChecklistView[];
  /** Lists nobody owns today that this person can take. */
  takeable?: SessionChecklists["takeable"];
  /** Their own lists someone else is doing today. */
  coveredByOthers?: SessionChecklists["coveredByOthers"];
  /** The restaurant's locale and time zone, for showing when each duty was ticked. */
  tickClock?: TickClock;
}) {
  const [state, formAction, pending] = useActionState(clockAction, initialState);
  const [earlierState, earlierAction, savingEarlier] = useActionState(clockOutEarlierAction, initialState);
  const [confirmingOut, setConfirmingOut] = useState(false);
  const [enteringLeftAt, setEnteringLeftAt] = useState(false);
  const [worked, setWorked] = useState("");
  const [requestState, requestAction, requesting] = useActionState(requestClockAction, initialRequestState);
  const [locating, setLocating] = useState(false);
  const [inAppBrowser, setInAppBrowser] = useState(false);
  const lastPosition = useRef<Position>(null);
  const [lists, setLists] = useState(checklists);
  const [savingTicks, setSavingTicks] = useState<Set<string>>(() => new Set());
  const [tickError, setTickError] = useState<string | null>(null);
  const [confirmingSkip, setConfirmingSkip] = useState(false);
  const [skipReason, setSkipReason] = useState("");
  const busy = locating || pending || requesting || savingEarlier || savingTicks.size > 0;
  const intent = clockedInSince ? "out" : "in";
  const shownLists = clockedInSince ? lists : [];
  const missed = missedCount(shownLists);

  // The page re-renders with fresh ticks after every punch.
  useEffect(() => {
    setLists(checklists);
  }, [checklists]);
  useEffect(() => {
    if (state.success) {
      setConfirmingSkip(false);
      setSkipReason("");
      setConfirmingOut(false);
    }
  }, [state]);
  useEffect(() => {
    if (earlierState.success) {
      setEnteringLeftAt(false);
      setConfirmingOut(false);
      setConfirmingSkip(false);
    }
  }, [earlierState]);

  function setDone(checklistId: string, itemId: string, done: boolean) {
    setLists((current) =>
      current.map((list) =>
        list.id !== checklistId
          ? list
          : { ...list, items: list.items.map((item) =>
                item.id === itemId ? { ...item, done, doneAt: done ? new Date().toISOString() : null } : item
              ) }
      )
    );
  }

  function toggleTick(checklistId: string, itemId: string, done: boolean) {
    if (savingTicks.has(itemId)) return;
    setTickError(null);
    setDone(checklistId, itemId, done);
    setSavingTicks((current) => new Set(current).add(itemId));
    const data = new FormData();
    data.set("token", token);
    data.set("checklist_id", checklistId);
    data.set("item_id", itemId);
    data.set("done", String(done));
    tickChecklistItemAction(data)
      .then((result) => {
        if (result.error) {
          setDone(checklistId, itemId, !done);
          setTickError(result.error);
        }
      })
      .catch(() => {
        setDone(checklistId, itemId, !done);
        setTickError("Couldn't save. Check your connection and try again.");
      })
      .finally(() =>
        setSavingTicks((current) => {
          const next = new Set(current);
          next.delete(itemId);
          return next;
        })
      );
  }

  function tapClock() {
    if (intent === "out") {
      if (openShift) setWorked(workedSoFar(openShift.clockInAt));
      if (openShift?.stale) {
        setEnteringLeftAt(true);
        return;
      }
      if (missed > 0) {
        setConfirmingSkip(true);
        return;
      }
      setConfirmingOut(true);
      return;
    }
    punch();
  }

  function cancelClockOut() {
    setConfirmingOut(false);
    setEnteringLeftAt(false);
    setConfirmingSkip(false);
  }

  function saveLeftAt(formData: FormData) {
    formData.set("token", token);
    earlierAction(formData);
  }

  useEffect(() => {
    setInAppBrowser(IN_APP_BROWSER.test(navigator.userAgent));
  }, []);

  function punch() {
    const data = new FormData();
    data.set("token", token);
    data.set("intent", intent);
    if (intent === "out" && missed > 0 && skipReason.trim()) data.set("checklist_skip_reason", skipReason.trim());
    const send = (position?: GeolocationPosition, error?: string) => {
      lastPosition.current = position
        ? {
            latitude: String(position.coords.latitude),
            longitude: String(position.coords.longitude),
            accuracy: String(position.coords.accuracy)
          }
        : null;
      if (lastPosition.current) {
        data.set("latitude", lastPosition.current.latitude);
        data.set("longitude", lastPosition.current.longitude);
        data.set("accuracy", lastPosition.current.accuracy);
      }
      if (error) data.set("location_error", error);
      setLocating(false);
      startTransition(() => formAction(data));
    };
    setLocating(true);
    if (!("geolocation" in navigator)) {
      send(undefined, "unsupported");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => send(position),
      (error) => send(undefined, error.code === 1 ? "denied" : error.code === 3 ? "timeout" : "unavailable"),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  function askManager(formData: FormData) {
    formData.set("token", token);
    formData.set("intent", state.blocked?.intent ?? intent);
    if (lastPosition.current) {
      formData.set("latitude", lastPosition.current.latitude);
      formData.set("longitude", lastPosition.current.longitude);
      formData.set("accuracy", lastPosition.current.accuracy);
    }
    requestAction(formData);
  }

  const blocked = state.blocked && state.blocked.intent === intent && !requestState.success && !pendingRequest;
  const panelOpen = (confirmingSkip && missed > 0) || confirmingOut || enteringLeftAt;

  return (
    <section className="mt-6 rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
      <h2 className={`flex items-center gap-2 font-black ${openShift?.otherDay ? "text-rose-700" : ""}`}>
        <Clock size={18} /> {clockedInSince ? `Clocked in since ${clockedInSince}` : "Not clocked in"}
      </h2>
      {clockedInSince && openShift?.stale ? (
        <p className="mt-2 flex gap-2 rounded-lg bg-rose-50 p-2 text-sm font-bold text-rose-800" role="alert">
          <AlertTriangle className="shrink-0" size={16} />
          You didn&apos;t clock out from that shift. Tap Clock out and enter the time you left, then clock in for today.
        </p>
      ) : null}
      <p className="mt-1 text-sm text-stone-600">{todayRoster ? `Today: ${todayRoster}` : "No shift on your roster today."}</p>
      {!clockedInSince && autoClockedOut ? (
        <p className="mt-2 flex gap-2 rounded-lg bg-amber-50 p-2 text-sm font-semibold text-amber-900" role="status">
          <AlertTriangle className="shrink-0" size={16} />
          {autoClockedOut}
        </p>
      ) : null}

      {inAppBrowser ? (
        <p className="mt-3 flex gap-2 rounded-lg bg-amber-50 p-2 text-xs font-semibold text-amber-900">
          <MapPinOff className="shrink-0" size={16} />
          You opened this inside an app, which may not share your location. Open it in Chrome or Safari (menu → Open in
          browser) and add it to your home screen.
        </p>
      ) : null}

      {pendingRequest ? (
        <div className="mt-4 rounded-lg bg-sky-50 p-3 text-sm font-semibold text-sky-900" role="status">
          Waiting for your manager to clock you {pendingRequest.intent} at {pendingRequest.time}.
          <form action={cancelClockRequestAction} className="mt-1">
            <input name="token" type="hidden" value={token} />
            <input name="request_id" type="hidden" value={pendingRequest.id} />
            <button className="focus-ring rounded text-xs font-bold text-sky-900 underline" type="submit">
              Cancel request
            </button>
          </form>
        </div>
      ) : null}

      {clockedInSince ? <ChecklistCover coveredByOthers={coveredByOthers} takeable={takeable} token={token} /> : null}

      <ShiftChecklist
        checklists={shownLists}
        clock={tickClock}
        error={tickError}
        onToggle={toggleTick}
        saving={savingTicks}
      />

      {confirmingSkip && missed > 0 && !enteringLeftAt ? (
        <div className="mt-4 grid gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
          <p className="text-sm font-black text-amber-950">
            {missed === 1 ? "1 duty isn't ticked." : `${missed} duties aren't ticked.`} Why not?
          </p>
          <p className="text-xs font-semibold text-amber-900">
            Not done:{" "}
            {shownLists
              .flatMap((list) => list.items)
              .filter((item) => !item.done)
              .map((item) => item.label)
              .join(", ")}
          </p>
          <textarea
            className="focus-ring rounded-lg border border-amber-200 bg-white px-2 py-2 text-sm"
            maxLength={CHECKLIST_SKIP_REASON_MAX}
            onChange={(event) => setSkipReason(event.target.value)}
            placeholder="e.g. Ahmed is still here and will close the gas"
            rows={2}
            value={skipReason}
          />
          <div className="flex flex-wrap gap-2">
            <button
              className="focus-ring inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-stone-900 px-3 py-3 text-sm font-black text-white disabled:opacity-60"
              disabled={busy || skipReason.trim().length < 3}
              onClick={punch}
              type="button"
            >
              {busy ? <Loader2 className="animate-spin" size={16} /> : <LogOut size={16} />}
              {locating ? "Checking location…" : "Clock out anyway"}
            </button>
            <button
              className="focus-ring rounded-lg border border-stone-300 bg-white px-3 py-3 text-sm font-black"
              disabled={busy}
              onClick={() => setConfirmingSkip(false)}
              type="button"
            >
              Back to the list
            </button>
          </div>
          <p className="text-xs text-amber-900">
            You clocked in at {clockedInSince}
            {worked ? ` · ${worked} so far` : ""}. Your manager sees what wasn&apos;t done and your reason.
          </p>
          {openShift ? (
            <button
              className="focus-ring justify-self-start rounded text-xs font-bold text-amber-950 underline"
              disabled={busy}
              onClick={() => setEnteringLeftAt(true)}
              type="button"
            >
              I left earlier: enter the time I left
            </button>
          ) : null}
        </div>
      ) : null}

      {confirmingOut && !enteringLeftAt && clockedInSince ? (
        <div className="mt-4 grid gap-2 rounded-lg border border-stone-300 bg-stone-50 p-3" role="dialog" aria-label="Confirm clock out">
          <p className="text-base font-black">Clock out now?</p>
          <p className="text-sm text-stone-700">
            You clocked in at <span className="font-bold">{clockedInSince}</span>
            {worked ? <> · {worked} so far</> : null}.
          </p>
          {openShift?.otherDay ? (
            <p className="text-xs font-bold text-rose-700">
              This shift started on an earlier day. If you left back then, choose &quot;I left earlier&quot;.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              className="focus-ring inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-stone-900 px-3 py-3 text-sm font-black text-white disabled:opacity-60"
              disabled={busy}
              onClick={punch}
              type="button"
            >
              {busy ? <Loader2 className="animate-spin" size={16} /> : <LogOut size={16} />}
              {locating ? "Checking location…" : "Yes, clock out now"}
            </button>
            <button
              className="focus-ring rounded-lg border border-stone-300 bg-white px-3 py-3 text-sm font-black"
              disabled={busy}
              onClick={cancelClockOut}
              type="button"
            >
              Cancel
            </button>
          </div>
          <button
            className="focus-ring justify-self-start rounded text-xs font-bold text-stone-700 underline"
            disabled={busy}
            onClick={() => setEnteringLeftAt(true)}
            type="button"
          >
            I left earlier: enter the time I left
          </button>
        </div>
      ) : null}

      {enteringLeftAt && clockedInSince && openShift ? (
        <form action={saveLeftAt} className="mt-4 grid gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3">
          <p className="text-base font-black text-rose-900">
            {openShift.stale ? "You forgot to clock out" : "When did you leave?"}
          </p>
          <p className="text-sm text-rose-900">
            You clocked in at <span className="font-bold">{clockedInSince}</span>. Enter the date and time you left. Your
            manager will be told and can correct it.
          </p>
          <label className="grid gap-1 text-xs font-bold text-rose-900">
            I left at
            <input
              className="focus-ring rounded-lg border border-rose-200 bg-white px-2 py-2 text-sm"
              max={openShift.leftLatest}
              min={openShift.leftEarliest}
              name="left_at"
              required
              type="datetime-local"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              className="focus-ring inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-stone-900 px-3 py-3 text-sm font-black text-white disabled:opacity-60"
              disabled={busy}
              type="submit"
            >
              {savingEarlier ? <Loader2 className="animate-spin" size={16} /> : <LogOut size={16} />}
              Save clock-out
            </button>
            <button
              className="focus-ring rounded-lg border border-stone-300 bg-white px-3 py-3 text-sm font-black"
              disabled={busy}
              onClick={cancelClockOut}
              type="button"
            >
              Cancel
            </button>
          </div>
          {openShift.stale ? (
            <button
              className="focus-ring justify-self-start rounded text-xs font-bold text-rose-900 underline"
              disabled={busy}
              onClick={() => {
                setEnteringLeftAt(false);
                if (missed > 0) setConfirmingSkip(true);
                else setConfirmingOut(true);
              }}
              type="button"
            >
              I&apos;m still at work: clock out now instead
            </button>
          ) : null}
          {earlierState.error ? (
            <p className="text-sm font-semibold text-rose-700" role="alert">
              {earlierState.error}
            </p>
          ) : null}
        </form>
      ) : null}

      <button
        className={`focus-ring mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-4 text-lg font-black text-white disabled:opacity-60 ${
          clockedInSince ? "bg-stone-900" : "bg-leaf"
        } ${panelOpen ? "hidden" : ""}`}
        disabled={busy}
        onClick={tapClock}
        type="button"
      >
        {busy ? <Loader2 className="animate-spin" size={20} /> : clockedInSince ? <LogOut size={20} /> : <LogIn size={20} />}
        {locating ? "Checking location…" : clockedInSince ? "Clock out" : "Clock in"}
      </button>
      <p className="mt-2 text-xs text-stone-500">
        {locationRequired
          ? "You need to be at the cafe: your location is checked once when you tap."
          : "Your location is checked once when you tap, to confirm you're at work."}
      </p>

      {rejectedRequest && rejectedRequest.intent === intent && !pendingRequest && !state.success ? (
        <p className="mt-3 text-sm font-semibold text-rose-700">
          Your manager didn&apos;t approve clocking you {rejectedRequest.intent} at {rejectedRequest.time}.
        </p>
      ) : null}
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
      {earlierState.success ? (
        <p className="mt-3 text-sm font-semibold text-leaf" role="status">
          {earlierState.success}
        </p>
      ) : null}
      {state.warning ? (
        <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs font-semibold text-amber-900">{state.warning}</p>
      ) : null}

      {blocked ? (
        <form action={askManager} className="mt-3 grid gap-2 rounded-lg border border-stone-200 p-3">
          <p className="text-sm font-bold">At work but can&apos;t {intent === "in" ? "clock in" : "clock out"}?</p>
          <input
            className="focus-ring rounded-lg border border-stone-200 px-2 py-2 text-sm"
            maxLength={200}
            name="note"
            placeholder="What happened? (optional)"
          />
          <button
            className="focus-ring inline-flex items-center justify-center gap-2 rounded-lg border border-stone-900 px-3 py-2 text-sm font-black disabled:opacity-60"
            disabled={busy}
            type="submit"
          >
            {requesting ? <Loader2 className="animate-spin" size={14} /> : null}
            Ask my manager to clock me {intent}
          </button>
        </form>
      ) : null}
      {requestState.error ? (
        <p className="mt-2 text-sm font-semibold text-rose-700" role="alert">
          {requestState.error}
        </p>
      ) : null}
      {requestState.success && !pendingRequest ? (
        <p className="mt-2 text-sm font-semibold text-leaf" role="status">
          {requestState.success}
        </p>
      ) : null}
    </section>
  );
}

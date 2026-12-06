"use client";

import { useActionState, useState } from "react";
import { Loader2, LocateFixed } from "lucide-react";
import {
  addAttendanceSessionAction,
  editAttendanceSessionAction,
  removeAttendanceSessionAction,
  saveAttendanceSettingsAction,
  type AttendanceFormState
} from "@/app/admin/staff/attendance/actions";

const initialState: AttendanceFormState = {};

const inputClass = "focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-2 py-1.5 text-sm font-semibold";
const buttonClass =
  "focus-ring inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-black disabled:opacity-60";

function Feedback({ state }: { state: AttendanceFormState }) {
  if (state.error) {
    return (
      <p className="text-xs font-semibold text-rose-700" role="alert">
        {state.error}
      </p>
    );
  }
  return state.success ? (
    <p className="text-xs font-semibold text-leaf" role="status">
      {state.success}
    </p>
  ) : null;
}

export function CafeLocationForm({
  latitude,
  longitude,
  radiusM
}: {
  latitude: number | null;
  longitude: number | null;
  radiusM: number;
}) {
  const [state, formAction, pending] = useActionState(saveAttendanceSettingsAction, initialState);
  const [lat, setLat] = useState(latitude === null ? "" : String(latitude));
  const [lng, setLng] = useState(longitude === null ? "" : String(longitude));
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);

  function useHere() {
    setLocateError(null);
    if (!("geolocation" in navigator)) {
      setLocateError("This browser can't share its location.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLat(position.coords.latitude.toFixed(6));
        setLng(position.coords.longitude.toFixed(6));
        setLocating(false);
        if (position.coords.accuracy > 50) {
          setLocateError(
            `This phone's location is only accurate to about ${Math.round(position.coords.accuracy)} m. Try again near a window or outside the door.`
          );
        }
      },
      () => {
        setLocating(false);
        setLocateError("Location was blocked. Allow location for this site and try again.");
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
  }

  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-[1fr_1fr_8rem_auto] sm:items-end">
      <label className="text-xs font-bold">
        Latitude
        <input className={inputClass} inputMode="decimal" name="latitude" onChange={(e) => setLat(e.target.value)} value={lat} />
      </label>
      <label className="text-xs font-bold">
        Longitude
        <input className={inputClass} inputMode="decimal" name="longitude" onChange={(e) => setLng(e.target.value)} value={lng} />
      </label>
      <label className="text-xs font-bold">
        Radius (m)
        <input className={inputClass} defaultValue={radiusM} inputMode="numeric" name="radius_m" />
      </label>
      <button className={`${buttonClass} bg-stone-900 text-white`} disabled={pending} type="submit">
        {pending ? <Loader2 className="animate-spin" size={14} /> : null}
        Save
      </button>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-4">
        <button className={`${buttonClass} border border-stone-200 bg-white`} disabled={locating} onClick={useHere} type="button">
          {locating ? <Loader2 className="animate-spin" size={14} /> : <LocateFixed size={14} />}
          Use this phone&apos;s location (stand inside the cafe)
        </button>
        {locateError ? <p className="text-xs font-semibold text-amber-800">{locateError}</p> : null}
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function AddAttendanceForm({
  staff,
  defaultDate
}: {
  staff: { id: string; full_name: string }[];
  defaultDate: string;
}) {
  const [state, formAction, pending] = useActionState(addAttendanceSessionAction, initialState);
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_12rem_12rem_1fr_auto] lg:items-end" key={state.success}>
      <label className="text-xs font-bold">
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
      <label className="text-xs font-bold">
        Clock in
        <input className={inputClass} defaultValue={`${defaultDate}T09:00`} name="clock_in" required type="datetime-local" />
      </label>
      <label className="text-xs font-bold">
        Clock out (blank = still working)
        <input className={inputClass} name="clock_out" type="datetime-local" />
      </label>
      <label className="text-xs font-bold">
        Reason
        <input className={inputClass} maxLength={300} name="reason" placeholder="Forgot to clock in" required />
      </label>
      <button className={`${buttonClass} bg-stone-900 text-white`} disabled={pending} type="submit">
        {pending ? <Loader2 className="animate-spin" size={14} /> : null}
        Add
      </button>
      <div className="sm:col-span-2 lg:col-span-5">
        <Feedback state={state} />
      </div>
    </form>
  );
}

/** "Fix" under a session: change its times (or clock them out), or remove it. */
export function AttendanceSessionEditor({
  sessionId,
  clockIn,
  clockOut,
  suggestedClockOut
}: {
  sessionId: string;
  /** datetime-local values in restaurant time. */
  clockIn: string;
  clockOut: string;
  suggestedClockOut: string;
}) {
  const [editState, editAction, editPending] = useActionState(editAttendanceSessionAction, initialState);
  const [removeState, removeAction, removePending] = useActionState(removeAttendanceSessionAction, initialState);
  return (
    <details className="mt-1">
      <summary className="focus-ring cursor-pointer rounded text-xs font-bold text-leaf underline">
        {clockOut ? "Fix" : "Fix / clock out"}
      </summary>
      <div className="mt-2 grid gap-3 rounded-lg border border-stone-200 bg-stone-50 p-3">
        <form action={editAction} className="grid gap-2 sm:grid-cols-2">
          <input name="session_id" type="hidden" value={sessionId} />
          <label className="text-xs font-bold">
            Clock in
            <input className={inputClass} defaultValue={clockIn} name="clock_in" required type="datetime-local" />
          </label>
          <label className="text-xs font-bold">
            Clock out
            <input className={inputClass} defaultValue={clockOut || suggestedClockOut} name="clock_out" type="datetime-local" />
          </label>
          <label className="text-xs font-bold sm:col-span-2">
            Reason
            <input className={inputClass} maxLength={300} name="reason" placeholder="Forgot to clock out" required />
          </label>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <button className={`${buttonClass} bg-stone-900 text-white`} disabled={editPending} type="submit">
              {editPending ? <Loader2 className="animate-spin" size={14} /> : null}
              Save change
            </button>
            <Feedback state={editState} />
          </div>
        </form>
        <form action={removeAction} className="flex flex-wrap items-end gap-2 border-t border-stone-200 pt-3">
          <input name="session_id" type="hidden" value={sessionId} />
          <label className="min-w-40 flex-1 text-xs font-bold">
            Reason to remove
            <input className={inputClass} maxLength={300} name="reason" placeholder="Clocked in by mistake" required />
          </label>
          <button className={`${buttonClass} border border-rose-200 bg-white text-rose-700`} disabled={removePending} type="submit">
            Remove
          </button>
          <Feedback state={removeState} />
        </form>
      </div>
    </details>
  );
}

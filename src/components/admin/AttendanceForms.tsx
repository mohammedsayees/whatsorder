"use client";

import { useActionState, useState, useTransition } from "react";
import { Loader2, LocateFixed } from "lucide-react";
import { MAX_ALERT_PHONES, type LateRules } from "@/lib/staff-late";
import { BREAK_ALERT_MODES, BREAK_ALERT_MODE_LABELS, type BreakSettings } from "@/lib/staff-breaks";
import {
  AUTO_CLOCK_OUT_MAX_HOURS,
  AUTO_CLOCK_OUT_MIN_HOURS,
  CLOCK_LOCATION_MODES,
  CLOCK_LOCATION_MODE_LABELS,
  type ClockLocationMode
} from "@/lib/staff-attendance";
import {
  addAttendanceSessionAction,
  decideClockRequestAction,
  editAttendanceSessionAction,
  loadWhatsAppGroupsAction,
  removeAttendanceSessionAction,
  saveAttendanceSettingsAction,
  saveAutoClockOutAction,
  saveBreakSettingsAction,
  saveLateRulesAction,
  type AttendanceFormState,
  type WhatsAppGroupsState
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
  radiusM,
  mode
}: {
  latitude: number | null;
  longitude: number | null;
  radiusM: number;
  mode: ClockLocationMode;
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
      <label className="text-xs font-bold sm:col-span-4">
        Clocking in away from the cafe
        <select className={inputClass} defaultValue={mode} name="clock_location_mode">
          {CLOCK_LOCATION_MODES.map((value) => (
            <option key={value} value={value}>
              {CLOCK_LOCATION_MODE_LABELS[value]}
            </option>
          ))}
        </select>
      </label>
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

function NotifyGroupCheckbox() {
  return (
    <label className="flex items-start gap-2 text-xs font-bold">
      <input className="mt-0.5 h-4 w-4" defaultChecked name="notify_group" type="checkbox" />
      <span>
        Send a reminder to the staff WhatsApp group
        <span className="block font-semibold text-stone-500">So they remember to clock out next time.</span>
      </span>
    </label>
  );
}

export type OpenSessionOption = {
  sessionId: string;
  /** e.g. "Shahul (7 Dec, in 4:02 PM)" */
  label: string;
  /** datetime-local values in restaurant time. */
  clockIn: string;
  suggestedClockOut: string;
};

export function ClockOutNow({ sessionId, name }: { sessionId: string; name: string }) {
  const [state, action, pending] = useActionState(editAttendanceSessionAction, initialState);
  return (
    <form action={action} className="mt-1">
      <input type="hidden" name="session_id" value={sessionId} />
      <input type="hidden" name="clock_out_now" value="yes" />
      <button type="submit" disabled={pending || Boolean(state.success)} aria-label={`Clock out ${name} now`}
        className="focus-ring min-h-11 rounded-lg border border-stone-300 bg-white px-4 text-sm font-bold text-ink disabled:opacity-60">
        {pending ? "Saving…" : state.success ? "Clocked out" : "Clock out now"}
      </button>
      {state.error && <p role="alert" className="max-w-xs text-sm text-rose-700">{state.error}</p>}
    </form>
  );
}

/**
 * Clock out someone who left without clocking out, straight from the
 * "clocked in" card (no need to find the day in the table). Optionally posts
 * a reminder to the alert group.
 */
export function ManagerClockOutForm({ sessions }: { sessions: OpenSessionOption[] }) {
  const [state, formAction, pending] = useActionState(editAttendanceSessionAction, initialState);
  const [selectedId, setSelectedId] = useState(sessions[0]?.sessionId ?? "");
  const selected = sessions.find((option) => option.sessionId === selectedId) ?? sessions[0];
  if (!selected) return null;
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-2" key={`${selected.sessionId}-${state.success ?? ""}`}>
      <input name="session_id" type="hidden" value={selected.sessionId} />
      <input name="clock_in" type="hidden" value={selected.clockIn} />
      {sessions.length > 1 ? (
        <label className="text-xs font-bold sm:col-span-2">
          Staff member
          <select className={inputClass} onChange={(event) => setSelectedId(event.target.value)} value={selected.sessionId}>
            {sessions.map((option) => (
              <option key={option.sessionId} value={option.sessionId}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="text-sm font-black sm:col-span-2">{selected.label}</p>
      )}
      <label className="text-xs font-bold">
        Left at
        <input
          className={inputClass}
          defaultValue={selected.suggestedClockOut}
          min={selected.clockIn}
          name="clock_out"
          required
          type="datetime-local"
        />
      </label>
      <label className="text-xs font-bold">
        Reason
        <input className={inputClass} defaultValue="Forgot to clock out" maxLength={300} name="reason" required />
      </label>
      <div className="sm:col-span-2">
        <NotifyGroupCheckbox />
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <button className={`${buttonClass} bg-stone-900 text-white`} disabled={pending} type="submit">
          {pending ? <Loader2 className="animate-spin" size={14} /> : null}
          Clock out
        </button>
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
          {clockOut ? null : (
            <div className="sm:col-span-2">
              <NotifyGroupCheckbox />
            </div>
          )}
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

/** Owner only: who gets late alerts and the optional payroll deduction. */
function AlertGroupPicker({ initialJid, initialName }: { initialJid: string | null; initialName: string | null }) {
  const [group, setGroup] = useState(initialJid ? { id: initialJid, name: initialName ?? "WhatsApp group" } : null);
  const [result, setResult] = useState<WhatsAppGroupsState>({});
  const [loading, startLoading] = useTransition();
  return (
    <div className="grid gap-2">
      <input name="alert_group_jid" type="hidden" value={group?.id ?? ""} />
      <input name="alert_group_name" type="hidden" value={group?.name ?? ""} />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">Group:</span>
        <span className="font-black">{group ? group.name : "None"}</span>
        <button
          className={`${buttonClass} border border-stone-200 bg-white`}
          disabled={loading}
          onClick={() => startLoading(async () => setResult(await loadWhatsAppGroupsAction()))}
          type="button"
        >
          {loading ? <Loader2 className="animate-spin" size={14} /> : null} {group ? "Change group" : "Choose group"}
        </button>
        {group ? (
          <button className={`${buttonClass} text-rose-700`} onClick={() => setGroup(null)} type="button">
            Remove
          </button>
        ) : null}
      </div>
      {result.error ? (
        <p className="text-xs font-semibold text-rose-700" role="alert">
          {result.error}
        </p>
      ) : null}
      {result.groups ? (
        <ul className="grid max-h-56 gap-1 overflow-y-auto rounded-lg border border-stone-200 p-1">
          {result.groups.map((option) => (
            <li key={option.id}>
              <button
                className={`focus-ring w-full rounded-md px-2 py-1.5 text-left text-sm font-semibold hover:bg-mint ${
                  option.id === group?.id ? "bg-mint" : ""
                }`}
                onClick={() => {
                  setGroup({ id: option.id, name: option.name || "WhatsApp group" });
                  setResult({});
                }}
                type="button"
              >
                {option.name || "Unnamed group"} <span className="text-xs text-stone-500">· {option.size} members</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function LateRulesForm({ rules, staffOnly }: { rules: LateRules; staffOnly?: boolean }) {
  const [state, formAction, pending] = useActionState(saveLateRulesAction, initialState);
  const [enabled, setEnabled] = useState(rules.deductionEnabled);
  const [noShow, setNoShow] = useState(rules.noShowEnabled);
  const phones = [...rules.alertPhones, ...Array(MAX_ALERT_PHONES).fill("")].slice(0, MAX_ALERT_PHONES);
  return (
    <form action={formAction} className="grid gap-5">
      <fieldset className="grid gap-2">
        <legend className="text-sm font-black">Where alerts go</legend>
        {staffOnly && (
          <label className="text-sm font-bold">
            <input type="checkbox" name="daily_summary" defaultChecked={rules.dailySummaryEnabled} /> Send yesterday’s attendance totals to the selected group each morning (UAE time). No names or salaries.
          </label>
        )}
        <AlertGroupPicker initialJid={rules.alertGroupJid} initialName={rules.alertGroupName} />
        <p className="text-xs text-stone-500">
          A WhatsApp group works when the restaurant&apos;s WhatsApp is connected by QR code (Settings → WhatsApp) and that
          number is a member of the group.
        </p>
        <div className="grid gap-2 sm:grid-cols-3">
          {phones.map((phone, index) => (
            <label className="text-xs font-bold text-stone-600" key={index}>
              Number {index + 1}
              <input className={inputClass} defaultValue={phone} inputMode="tel" name="alert_phone" placeholder="05x xxx xxxx" />
            </label>
          ))}
        </div>
        <p className="text-xs text-stone-500">
          Salary advance requests go to these numbers only, never the group. Leave the group and numbers empty to turn
          alerts off. Numbers only get WhatsApp messages if they messaged the
          restaurant&apos;s WhatsApp in the last 24 hours (unless your WhatsApp connection allows messages any time).
        </p>
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="text-sm font-black">Alerts</legend>
        <label className="text-xs font-bold text-stone-600 sm:w-64">
          Late: alert when late by more than (minutes)
          <input className={inputClass} defaultValue={rules.alertMinutes} max={240} min={1} name="alert_minutes" type="number" />
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input checked={noShow} name="no_show_enabled" onChange={(event) => setNoShow(event.target.checked)} type="checkbox" />
          Alert when someone hasn&apos;t clocked in for their shift, or hasn&apos;t clocked out an hour after it ends
        </label>
        <label className={`text-xs font-bold text-stone-600 sm:w-64 ${noShow ? "" : "opacity-50"}`}>
          Not clocked in after shift start (minutes)
          <input className={inputClass} defaultValue={rules.noShowMinutes} max={240} min={5} name="no_show_minutes" type="number" />
        </label>
        <p className="text-xs text-stone-500">
          Checked every 5 minutes for rostered staff who aren&apos;t on approved leave. One alert per person per day.
        </p>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input defaultChecked={rules.punchAlertsEnabled} name="punch_alerts_enabled" type="checkbox" />
          Post every clock-in and clock-out to the WhatsApp group
        </label>
        <p className="text-xs text-stone-500">
          Group only (not the numbers above), e.g. “✅ Ali clocked in at 10:58 · at the cafe”. Needs a group chosen above.
          A late clock-in posts the late alert instead.
        </p>
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="text-sm font-black">Pay deduction for repeated late arrivals</legend>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input checked={enabled} name="deduction_enabled" onChange={(event) => setEnabled(event.target.checked)} type="checkbox" />
          Deduct pay in payroll for late arrivals
        </label>
        <div className={`grid gap-2 sm:grid-cols-3 ${enabled ? "" : "opacity-50"}`}>
          <label className="text-xs font-bold text-stone-600">
            Late by more than (minutes)
            <input className={inputClass} defaultValue={rules.deductionAfterMinutes} max={240} min={5} name="deduction_after_minutes" type="number" />
          </label>
          <label className="text-xs font-bold text-stone-600">
            Times in a month
            <input className={inputClass} defaultValue={rules.deductionCount} max={31} min={1} name="deduction_count" type="number" />
          </label>
          <label className="text-xs font-bold text-stone-600">
            Deduct (days of pay)
            <select className={inputClass} defaultValue={String(rules.deductionDays)} name="deduction_days">
              {[0.5, 1, 1.5, 2, 3, 4, 5].map((days) => (
                <option key={days} value={String(days)}>
                  {days === 0.5 ? "Half a day" : `${days} day${days === 1 ? "" : "s"}`}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className={`flex items-center gap-2 text-sm font-semibold ${enabled ? "" : "opacity-50"}`}>
          <input defaultChecked={rules.deductionRepeats} name="deduction_repeats" type="checkbox" />
          Deduct again for every further set (e.g. 6 late arrivals = 2 deductions)
        </label>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <button className={`${buttonClass} bg-leaf text-white`} disabled={pending} type="submit">
          {pending ? <Loader2 className="animate-spin" size={14} /> : null} Save late rules
        </button>
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function BreakSettingsForm({ settings, hasGroup }: { settings: BreakSettings; hasGroup: boolean }) {
  const [state, formAction, pending] = useActionState(saveBreakSettingsAction, initialState);
  return (
    <form action={formAction} className="grid gap-4">
      <fieldset className="grid gap-2">
        <legend className="text-sm font-black">What the WhatsApp group sees</legend>
        {BREAK_ALERT_MODES.map((mode) => (
          <label className="flex items-center gap-2 text-sm font-semibold" key={mode}>
            <input defaultChecked={settings.alertsMode === mode} name="break_alerts_mode" type="radio" value={mode} />
            {BREAK_ALERT_MODE_LABELS[mode]}
          </label>
        ))}
        <p className="text-xs text-stone-500">
          e.g. “☕ Ali on break at 3:10 pm (15 min) · still on shift: Sara”, then “↩️ Ali back from break at 3:24 pm (14
          min)”. If nobody else would be at the cafe, the staff member is warned first and the group is told, unless this
          is set to nothing. Over-time alerts also go to the alert numbers.
          {hasGroup ? "" : " Choose a group under Late & no-show rules first."}
        </p>
      </fieldset>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="text-xs font-bold text-stone-600">
          Break length when the roster has none (minutes)
          <input
            className={inputClass}
            defaultValue={settings.breakAllowanceMinutes}
            max={120}
            min={5}
            name="break_allowance_minutes"
            type="number"
          />
        </label>
        <label className="text-xs font-bold text-stone-600">
          Errand length (minutes)
          <input
            className={inputClass}
            defaultValue={settings.errandAllowanceMinutes}
            max={240}
            min={5}
            name="errand_allowance_minutes"
            type="number"
          />
        </label>
        <label className="text-xs font-bold text-stone-600">
          Delivery trip length (minutes)
          <input
            className={inputClass}
            defaultValue={settings.deliveryAllowanceMinutes}
            max={240}
            min={5}
            name="delivery_allowance_minutes"
            type="number"
          />
        </label>
      </div>
      <p className="text-xs text-stone-500">
        A break on the roster is the total for that shift, so two breaks share it. Over-time alerts go out{" "}
        5 minutes after the time is up, once per break.
      </p>
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input defaultChecked={settings.riderTripAlertsEnabled} name="rider_trip_alerts_enabled" type="checkbox" />
        Post when a clocked-in staff member who is also a rider leaves with an order and delivers it from the rider page
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button className={`${buttonClass} bg-leaf text-white`} disabled={pending} type="submit">
          {pending ? <Loader2 className="animate-spin" size={14} /> : null} Save break settings
        </button>
        <Feedback state={state} />
      </div>
    </form>
  );
}

const AUTO_CLOCK_OUT_CHOICES = Array.from(
  { length: AUTO_CLOCK_OUT_MAX_HOURS - AUTO_CLOCK_OUT_MIN_HOURS + 1 },
  (_, index) => AUTO_CLOCK_OUT_MIN_HOURS + index
);

/** Owner: when to close shifts nobody clocked out of. */
export function AutoClockOutForm({ hours }: { hours: number | null }) {
  const [state, formAction, pending] = useActionState(saveAutoClockOutAction, initialState);
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3">
      <label className="text-xs font-bold text-stone-600">
        Clock out automatically
        <select className={inputClass} defaultValue={hours === null ? "" : String(hours)} name="auto_clock_out_hours">
          {AUTO_CLOCK_OUT_CHOICES.map((choice) => (
            <option key={choice} value={choice}>
              {choice} hours after the shift ends
            </option>
          ))}
          <option value="">Off</option>
        </select>
      </label>
      <button className={`${buttonClass} bg-leaf text-white`} disabled={pending} type="submit">
        {pending ? <Loader2 className="animate-spin" size={14} /> : null} Save
      </button>
      <Feedback state={state} />
    </form>
  );
}

/** Approve or reject a staff "clock me in/out" request. */
export function ClockRequestDecisionForm({ requestId }: { requestId: string }) {
  const [state, formAction, pending] = useActionState(decideClockRequestAction, initialState);
  if (state.success) return <Feedback state={state} />;
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <input name="request_id" type="hidden" value={requestId} />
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
        Reject
      </button>
      <Feedback state={state} />
    </form>
  );
}

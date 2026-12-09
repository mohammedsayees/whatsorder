"use client";

import { useActionState, useState } from "react";
import { BellRing, Loader2, Plus, Send } from "lucide-react";
import {
  addRosterShiftAction,
  copyPreviousWeekAction,
  createShiftTemplateAction,
  fillDaysOffAction,
  publishRosterWeekAction,
  saveShiftRemindersAction,
  setRosterDayOffAction,
  type PublishRosterState,
  type RosterFormState
} from "@/app/admin/staff/roster/actions";
import { formatShiftTimes, type ShiftTemplate } from "@/lib/staff-roster";

const initialState: RosterFormState = {};
const initialPublishState: PublishRosterState = {};

const inputClass = "focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-2 py-1.5 text-sm font-semibold";
const buttonClass =
  "focus-ring inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-black disabled:opacity-60";

function Feedback({ state }: { state: RosterFormState }) {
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

/** The "+" in a roster cell: add a shift (template or custom) or mark a day off. */
export function RosterCellEditor({
  staffId,
  staffName,
  workDate,
  dayLabel,
  templates
}: {
  staffId: string;
  staffName: string;
  workDate: string;
  dayLabel: string;
  templates: ShiftTemplate[];
}) {
  const [state, formAction, pending] = useActionState(addRosterShiftAction, initialState);
  const [choice, setChoice] = useState<string>(templates[0]?.id ?? "custom");

  return (
    <details className="group">
      <summary
        aria-label={`Add to ${staffName}'s roster on ${dayLabel}`}
        className="focus-ring flex cursor-pointer list-none items-center justify-center rounded-md border border-dashed border-stone-300 py-1 text-stone-400 hover:border-leaf hover:text-leaf"
      >
        <Plus size={14} />
      </summary>
      <div className="mt-2 grid w-56 gap-2 rounded-lg border border-stone-200 bg-white p-3 text-left shadow-lg">
        <p className="text-xs font-black">
          {staffName} · {dayLabel}
        </p>
        <form action={formAction} className="grid gap-2" key={state.success}>
          <input name="staff_id" type="hidden" value={staffId} />
          <input name="work_date" type="hidden" value={workDate} />
          <label className="text-xs font-bold">
            Shift
            <select className={inputClass} name="template_id" onChange={(event) => setChoice(event.target.value)} value={choice}>
              {templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name} ({formatShiftTimes(template.start_time, template.end_time)})
                </option>
              ))}
              <option value="custom">Custom times</option>
            </select>
          </label>
          {choice === "custom" ? (
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs font-bold">
                Start
                <input className={inputClass} name="start_time" required type="time" />
              </label>
              <label className="text-xs font-bold">
                End
                <input className={inputClass} name="end_time" required type="time" />
              </label>
              <label className="col-span-2 text-xs font-bold">
                Break (minutes)
                <input className={inputClass} inputMode="numeric" name="break_minutes" placeholder="0" />
              </label>
            </div>
          ) : null}
          <label className="text-xs font-bold">
            Note (optional)
            <input className={inputClass} maxLength={200} name="note" />
          </label>
          <button className={`${buttonClass} bg-stone-900 text-white`} disabled={pending} type="submit">
            {pending ? <Loader2 className="animate-spin" size={14} /> : null}
            Add shift
          </button>
          <Feedback state={state} />
        </form>
        <form
          action={setRosterDayOffAction}
          onSubmit={(event) => {
            if (!window.confirm(`Mark ${dayLabel} as a day off for ${staffName}? Any shifts that day are removed.`)) {
              event.preventDefault();
            }
          }}
        >
          <input name="staff_id" type="hidden" value={staffId} />
          <input name="work_date" type="hidden" value={workDate} />
          <button className={`${buttonClass} w-full border border-stone-200 bg-white text-stone-700`} type="submit">
            Mark day off
          </button>
        </form>
      </div>
    </details>
  );
}

export function WeekShortcutForms({ weekStart }: { weekStart: string }) {
  const [copyState, copyAction, copyPending] = useActionState(copyPreviousWeekAction, initialState);
  const [fillState, fillAction, fillPending] = useActionState(fillDaysOffAction, initialState);
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        <form action={copyAction}>
          <input name="week_start" type="hidden" value={weekStart} />
          <button className={`${buttonClass} border border-stone-200 bg-white`} disabled={copyPending} type="submit">
            {copyPending ? <Loader2 className="animate-spin" size={14} /> : null}
            Copy last week
          </button>
        </form>
        <form action={fillAction}>
          <input name="week_start" type="hidden" value={weekStart} />
          <button className={`${buttonClass} border border-stone-200 bg-white`} disabled={fillPending} type="submit">
            {fillPending ? <Loader2 className="animate-spin" size={14} /> : null}
            Fill usual days off
          </button>
        </form>
      </div>
      <Feedback state={copyState} />
      <Feedback state={fillState} />
    </div>
  );
}

export function PublishRosterForm({
  weekStart,
  label,
  groupName
}: {
  weekStart: string;
  label: string;
  /** The staff alert group set in Attendance settings, if any. */
  groupName?: string | null;
}) {
  const [state, formAction, pending] = useActionState(publishRosterWeekAction, initialPublishState);
  return (
    <div className="grid gap-2">
      <form action={formAction} className="grid gap-2">
        <input name="week_start" type="hidden" value={weekStart} />
        {groupName ? (
          <label className="inline-flex items-center gap-2 text-sm font-bold">
            <input className="h-4 w-4 accent-leaf" defaultChecked name="send_to_group" type="checkbox" value="1" />
            Also post to the “{groupName}” WhatsApp group
          </label>
        ) : null}
        <button className={`${buttonClass} bg-leaf text-white`} disabled={pending} type="submit">
          {pending ? <Loader2 className="animate-spin" size={14} /> : <Send size={14} />}
          {label}
        </button>
      </form>
      <Feedback state={state} />
      {state.manual && state.manual.length > 0 ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs font-bold text-amber-900">
            WhatsApp only lets the restaurant message people who wrote to it in the last 24 hours. Send these from
            this phone:
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {state.manual.map((person) => (
              <li key={person.name}>
                <a
                  className={`${buttonClass} bg-white text-leaf ring-1 ring-amber-200`}
                  href={person.whatsAppUrl}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  <Send size={14} /> {person.name}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function ShiftRemindersForm({ enabled, minutes }: { enabled: boolean; minutes: number }) {
  const [state, formAction, pending] = useActionState(saveShiftRemindersAction, initialState);
  return (
    <form action={formAction} className="grid gap-2">
      <label className="inline-flex items-center gap-2 text-sm font-bold">
        <input className="h-4 w-4 accent-leaf" defaultChecked={enabled} name="shift_reminders_enabled" type="checkbox" />
        WhatsApp each person a reminder before their shift
      </label>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs font-bold">
          Minutes before
          <input
            className={`${inputClass} w-24`}
            defaultValue={minutes}
            inputMode="numeric"
            max={240}
            min={5}
            name="shift_reminder_minutes"
            required
            type="number"
          />
        </label>
        <button className={`${buttonClass} bg-white text-leaf ring-1 ring-stone-200`} disabled={pending} type="submit">
          {pending ? <Loader2 className="animate-spin" size={14} /> : <BellRing size={14} />}
          Save
        </button>
      </div>
      <p className="text-xs text-stone-500">
        Every shift, including split shifts, in published weeks. Nobody on leave is reminded. Sent from the
        restaurant&apos;s linked WhatsApp number (Settings → WhatsApp).
      </p>
      <Feedback state={state} />
    </form>
  );
}

export function ShiftTemplateForm() {
  const [state, formAction, pending] = useActionState(createShiftTemplateAction, initialState);
  return (
    <form action={formAction} className="grid gap-2 sm:grid-cols-[1fr_8rem_8rem_8rem_auto] sm:items-end" key={state.success}>
      <label className="text-xs font-bold">
        Name
        <input className={inputClass} maxLength={40} name="name" placeholder="Morning" required />
      </label>
      <label className="text-xs font-bold">
        Start
        <input className={inputClass} name="start_time" required type="time" />
      </label>
      <label className="text-xs font-bold">
        End
        <input className={inputClass} name="end_time" required type="time" />
      </label>
      <label className="text-xs font-bold">
        Break (min)
        <input className={inputClass} inputMode="numeric" name="break_minutes" placeholder="0" />
      </label>
      <button className={`${buttonClass} bg-stone-900 text-white`} disabled={pending} type="submit">
        {pending ? <Loader2 className="animate-spin" size={14} /> : null}
        Save shift
      </button>
      <div className="sm:col-span-5">
        <Feedback state={state} />
      </div>
    </form>
  );
}

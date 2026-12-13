"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";
import { Loader2, Trash2 } from "lucide-react";
import {
  deleteChecklistAction,
  saveChecklistAction,
  saveChecklistAlertsAction,
  type ChecklistFormState
} from "@/app/admin/staff/checklists/actions";
import {
  CHECKLIST_ITEMS_MAX,
  CHECKLIST_NAME_MAX,
  CHECKLIST_OWNERS_MAX,
  OPENING_DEADLINE_DEFAULT_MINUTES,
  OPENING_DEADLINE_MAX_MINUTES,
  OPENING_DEADLINE_MIN_MINUTES,
  dutiesRows,
  exampleChecklistName,
  type ChecklistMoment
} from "@/lib/staff-checklist";

const initialState: ChecklistFormState = {};
const inputClass = "focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-2 py-1.5 text-sm font-semibold";

function Status({ state }: { state: ChecklistFormState }) {
  if (state.error) {
    return (
      <p className="text-sm font-semibold text-rose-700" role="alert">
        {state.error}
      </p>
    );
  }
  if (state.success) {
    return (
      <p className="text-sm font-semibold text-leaf" role="status">
        {state.success}
      </p>
    );
  }
  return null;
}

/** Create or edit one checklist: name, start or end of shift, which shift, on/off and its duties. */
export function ChecklistEditForm({
  checklist,
  templates,
  staff,
  defaultMoment = "clock_out",
  takenNames = []
}: {
  checklist: {
    id: string;
    name: string;
    moment: ChecklistMoment;
    shift_template_id: string | null;
    active: boolean;
    items: string[];
    ownerIds: string[];
  } | null;
  templates: { id: string; name: string }[];
  /** People who can own a list (current staff, plus anyone already owning this one). */
  staff: { id: string; name: string }[];
  /** For a new checklist. */
  defaultMoment?: ChecklistMoment;
  /** For a new checklist: names already in use, so the example name isn't one of them. */
  takenNames?: string[];
}) {
  const [state, formAction, pending] = useActionState(saveChecklistAction, initialState);
  const formRef = useRef<HTMLFormElement>(null);
  // The "new checklist" form empties once the checklist is added.
  useEffect(() => {
    if (!checklist && state.success) formRef.current?.reset();
  }, [checklist, state]);
  return (
    <form
      className="grid gap-3"
      ref={formRef}
      // Submitted by hand so React doesn't reset the fields: a failed save
      // must keep what was typed.
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      {checklist ? <input name="checklist_id" type="hidden" value={checklist.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs font-bold text-stone-600">
          Name
          <input
            className={inputClass}
            defaultValue={checklist?.name ?? ""}
            maxLength={CHECKLIST_NAME_MAX}
            name="name"
            placeholder={checklist ? undefined : exampleChecklistName(defaultMoment, takenNames)}
            required
          />
        </label>
        <label className="text-xs font-bold text-stone-600">
          When
          <select className={inputClass} defaultValue={checklist?.moment ?? defaultMoment} name="moment">
            <option value="clock_in">Start of shift: right after clocking in</option>
            <option value="clock_out">End of shift: before clocking out</option>
          </select>
        </label>
        <label className="text-xs font-bold text-stone-600">
          Who sees it
          <select className={inputClass} defaultValue={checklist?.shift_template_id ?? ""} name="shift_template_id">
            <option value="">Everyone, every shift</option>
            {templates.map((template) => (
              <option key={template.id} value={template.id}>
                Only people rostered on the {template.name} shift
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="text-xs font-bold text-stone-600">
        Duties, one per line (up to {CHECKLIST_ITEMS_MAX})
        <textarea
          className={`${inputClass} font-normal leading-6`}
          defaultValue={checklist?.items.join("\n") ?? ""}
          name="items"
          rows={dutiesRows(checklist?.items ?? [])}
          placeholder={"Gas valve off\nFridges and freezers closed\nFloor mopped\nRubbish taken out\nCash drawer counted"}
          required
        />
      </label>
      {staff.length > 0 ? (
        <fieldset className="grid gap-1">
          <legend className="text-xs font-bold text-stone-600">Whose duty is it? (optional, up to {CHECKLIST_OWNERS_MAX})</legend>
          {/* Spelled out on the new-list form; folded away on each saved list so it isn't repeated down the page. */}
          <details className="text-xs text-stone-500" open={!checklist}>
            <summary className="cursor-pointer font-semibold text-stone-600">How this works</summary>
            <p className="mt-1">
              Leave everyone unticked and anyone it applies to can tick it. Tick people and only they see it; when none
              of them is working (leave, day off, not clocked in), the alert group is told and anyone on the shift can
              tap &ldquo;I&apos;ll do it today&rdquo;.
            </p>
          </details>
          <div className="mt-1 grid gap-1 sm:grid-cols-3">
            {staff.map((member) => (
              <label className="flex items-center gap-2 text-sm font-semibold" key={member.id}>
                <input
                  defaultChecked={checklist?.ownerIds.includes(member.id) ?? false}
                  name="owner_ids"
                  type="checkbox"
                  value={member.id}
                />
                {member.name}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <label className="flex items-center gap-2 text-sm font-bold">
        <input defaultChecked={checklist?.active ?? true} name="active" type="checkbox" />
        On: show it to staff while they&apos;re clocked in
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button
          className="focus-ring inline-flex items-center gap-2 rounded-lg bg-stone-900 px-4 py-2 text-sm font-black text-white disabled:opacity-60"
          disabled={pending}
          type="submit"
        >
          {pending ? <Loader2 className="animate-spin" size={14} /> : null}
          {checklist ? "Save" : "Add checklist"}
        </button>
        <Status state={state} />
      </div>
    </form>
  );
}

export function DeleteChecklistForm({ checklistId, name }: { checklistId: string; name: string }) {
  const [state, formAction, pending] = useActionState(deleteChecklistAction, initialState);
  return (
    <form
      action={formAction}
      className="flex flex-wrap items-center gap-3"
      onSubmit={(event) => {
        if (!window.confirm(`Delete the ${name} checklist? Results already recorded are kept.`)) event.preventDefault();
      }}
    >
      <input name="checklist_id" type="hidden" value={checklistId} />
      <button
        className="focus-ring inline-flex items-center gap-1 rounded text-sm font-bold text-rose-700 disabled:opacity-60"
        disabled={pending}
        type="submit"
      >
        <Trash2 size={14} /> Delete checklist
      </button>
      <Status state={state} />
    </form>
  );
}

export function ChecklistAlertsForm({
  enabled,
  hasTargets,
  ownerAlertsEnabled,
  hasGroup,
  openingDeadlineMinutes
}: {
  enabled: boolean;
  hasTargets: boolean;
  ownerAlertsEnabled: boolean;
  hasGroup: boolean;
  /** Null = the start-of-shift deadline alert is off. */
  openingDeadlineMinutes: number | null;
}) {
  const [state, formAction, pending] = useActionState(saveChecklistAlertsAction, initialState);
  return (
    <form action={formAction} className="grid gap-2">
      <label className="flex items-start gap-2 text-sm font-bold">
        <input className="mt-1" defaultChecked={enabled} name="checklist_alerts_enabled" type="checkbox" />
        <span>
          WhatsApp me when someone clocks out with duties not done
          <span className="block text-xs font-semibold text-stone-500">
            {hasTargets
              ? "Sent to the alert group and numbers set in Attendance, with what was missed and their reason."
              : "Set an alert group or numbers in Attendance first, or nothing will be sent."}
          </span>
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm font-bold">
        <input className="mt-1" defaultChecked={ownerAlertsEnabled} name="checklist_owner_alerts_enabled" type="checkbox" />
        <span>
          Tell the alert group when nobody whose duty it is is working
          <span className="block text-xs font-semibold text-stone-500">
            {hasGroup
              ? "For lists with people chosen. Posted once someone else is on shift, with one reminder after 30 minutes if nobody has taken it. Needs WhatsApp Web connected."
              : "Set an alert group in Attendance first. Staff on shift still see an “I’ll do it today” card."}
          </span>
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm font-bold">
        <input
          className="mt-1"
          defaultChecked={openingDeadlineMinutes !== null}
          name="checklist_opening_deadline_enabled"
          type="checkbox"
        />
        <span>
          WhatsApp me when start-of-shift duties aren&rsquo;t done within{" "}
          <input
            aria-label="Minutes after clocking in"
            className="focus-ring mx-1 inline-block w-16 rounded border border-stone-300 px-1.5 py-0.5 text-sm"
            defaultValue={openingDeadlineMinutes ?? OPENING_DEADLINE_DEFAULT_MINUTES}
            inputMode="numeric"
            max={OPENING_DEADLINE_MAX_MINUTES}
            min={OPENING_DEADLINE_MIN_MINUTES}
            name="checklist_opening_deadline_minutes"
            type="number"
          />{" "}
          minutes of clocking in
          <span className="block text-xs font-semibold text-stone-500">
            {hasTargets
              ? "Once per list and shift, to the alert group and numbers, with what isn’t ticked yet. Lists made after someone clocked in don’t count for that shift."
              : "Set an alert group or numbers in Attendance first, or nothing will be sent."}
          </span>
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button
          className="focus-ring inline-flex items-center gap-2 rounded-lg border border-stone-900 px-3 py-1.5 text-sm font-black disabled:opacity-60"
          disabled={pending}
          type="submit"
        >
          {pending ? <Loader2 className="animate-spin" size={14} /> : null}
          Save
        </button>
        <Status state={state} />
      </div>
    </form>
  );
}

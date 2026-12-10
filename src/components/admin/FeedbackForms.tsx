"use client";

import { startTransition, useActionState, useState } from "react";
import { Loader2 } from "lucide-react";
import { updateFeedbackAction, type FeedbackFormState } from "@/app/admin/staff/feedback/actions";
import { FEEDBACK_REPLY_HINTS, FEEDBACK_REPLY_MAX, FEEDBACK_STATUSES, FEEDBACK_STATUS_LABELS, type FeedbackStatus } from "@/lib/staff-feedback";

const initialState: FeedbackFormState = {};
const inputClass = "focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-2 py-1.5 text-sm font-semibold";

/** Status, reply and "acted on" for one message. */
export function FeedbackUpdateForm({
  feedbackId,
  status,
  reply,
  actedOn,
  anonymous
}: {
  feedbackId: string;
  status: FeedbackStatus;
  reply: string | null;
  actedOn: boolean;
  anonymous: boolean;
}) {
  const [state, formAction, pending] = useActionState(updateFeedbackAction, initialState);
  // Shows the real status; typing a reply to a "Received" message moves it to
  // "Looking into it" (the server applies the same rule).
  const [currentStatus, setCurrentStatus] = useState<FeedbackStatus>(status);
  const [currentReply, setCurrentReply] = useState(reply ?? "");
  return (
    <form
      className="mt-3 grid gap-2"
      // Submitted by hand so React doesn't reset the fields: a failed save
      // must keep the reply that was typed.
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <input name="feedback_id" type="hidden" value={feedbackId} />
      <div className="grid gap-2 sm:grid-cols-[12rem_1fr]">
        <label className="text-xs font-bold text-stone-600">
          Status
          <select
            className={inputClass}
            name="status"
            onChange={(event) => setCurrentStatus(event.target.value as FeedbackStatus)}
            value={currentStatus}
          >
            {FEEDBACK_STATUSES.map((value) => (
              <option key={value} value={value}>
                {FEEDBACK_STATUS_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-bold text-stone-600">
          Reply (optional){anonymous ? " · shown on their staff page" : " · shown on their staff page and sent on WhatsApp"}
          <textarea
            className={inputClass}
            maxLength={FEEDBACK_REPLY_MAX}
            name="reply"
            onChange={(event) => {
              setCurrentReply(event.target.value);
              if (event.target.value.trim() && currentStatus === "new") setCurrentStatus("looking");
            }}
            rows={2}
            value={currentReply}
          />
          {FEEDBACK_REPLY_HINTS[currentStatus] ? (
            <span className="mt-1 block font-semibold text-amber-700">{FEEDBACK_REPLY_HINTS[currentStatus]}</span>
          ) : null}
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm font-bold">
          <input className="h-4 w-4 accent-leaf" defaultChecked={actedOn} name="acted_on" type="checkbox" />
          Acted on (it changed something)
        </label>
        <button
          className="focus-ring ml-auto inline-flex items-center gap-2 rounded-lg bg-leaf px-3 py-2 text-sm font-black text-white disabled:opacity-60"
          disabled={pending}
          type="submit"
        >
          {pending ? <Loader2 className="animate-spin" size={14} /> : null} Save
        </button>
      </div>
      {state.error ? (
        <p className="text-xs font-semibold text-rose-700" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.success ? (
        <p className="text-xs font-semibold text-leaf" role="status">
          {state.success}
        </p>
      ) : null}
      {state.warning ? (
        <p className="text-xs font-semibold text-amber-800" role="status">
          {state.warning}{" "}
          {state.manualWhatsAppUrl ? (
            <a className="underline" href={state.manualWhatsAppUrl} rel="noreferrer" target="_blank">
              Open WhatsApp
            </a>
          ) : null}
        </p>
      ) : null}
    </form>
  );
}

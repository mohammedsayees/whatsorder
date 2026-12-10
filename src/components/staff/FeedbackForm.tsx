"use client";

import { startTransition, useActionState, useState } from "react";
import { Loader2, Lock } from "lucide-react";
import { sendFeedbackAction, type StaffFeedbackState } from "@/app/staff/[token]/feedback-actions";
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_CATEGORY_LABELS,
  FEEDBACK_MESSAGE_MAX,
  FEEDBACK_PLACEHOLDERS,
  isFeedbackCategory
} from "@/lib/staff-feedback";

const initialState: StaffFeedbackState = {};
const inputClass = "focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2 text-base font-semibold";

export function FeedbackForm({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState(sendFeedbackAction, initialState);
  // The form stays open until a message is sent (errors show inside it).
  const [openedWith, setOpenedWith] = useState<StaffFeedbackState | null>(null);
  // Submitted by hand rather than through <form action>: React resets a form
  // after its action runs, and an error (such as the daily limit) must not
  // throw away what was written.
  const [category, setCategory] = useState<string>("idea");
  const [message, setMessage] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [ownerOnly, setOwnerOnly] = useState(false);
  const open = openedWith !== null && (state === openedWith || !state.success);

  if (!open) {
    return (
      <>
        {state.success ? (
          <p className="mt-3 rounded-lg bg-mint p-3 text-sm font-bold text-leaf" role="status">
            {state.success}
          </p>
        ) : null}
        <button
          className="focus-ring mt-3 w-full rounded-lg border border-leaf px-4 py-2.5 font-black text-leaf"
          onClick={() => {
            setCategory("idea");
            setMessage("");
            setAnonymous(false);
            setOwnerOnly(false);
            setOpenedWith(state);
          }}
          type="button"
        >
          Send an idea or feedback
        </button>
      </>
    );
  }

  return (
    <form
      className="mt-3 grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <input name="token" type="hidden" value={token} />
      <label className="text-sm font-bold">
        What is it about?
        <select className={inputClass} name="category" onChange={(event) => setCategory(event.target.value)} value={category}>
          {FEEDBACK_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {FEEDBACK_CATEGORY_LABELS[category]}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-bold">
        Your message
        <textarea
          className={inputClass}
          maxLength={FEEDBACK_MESSAGE_MAX}
          name="message"
          onChange={(event) => setMessage(event.target.value)}
          placeholder={FEEDBACK_PLACEHOLDERS[isFeedbackCategory(category) ? category : "other"]}
          required
          rows={4}
          value={message}
        />
      </label>
      <label className="flex items-start gap-2 text-sm font-bold">
        <input
          checked={anonymous}
          className="mt-1 h-4 w-4 accent-leaf"
          name="anonymous"
          onChange={(event) => setAnonymous(event.target.checked)}
          type="checkbox"
        />
        Send without my name
      </label>
      {anonymous ? (
        <p className="-mt-1 flex items-start gap-2 rounded-lg bg-mint p-2 text-xs font-semibold text-leaf">
          <Lock aria-hidden className="mt-0.5 shrink-0" size={14} />
          Your name won&apos;t be saved. Management sees only the date, not the time.
        </p>
      ) : null}
      <label className="flex items-start gap-2 text-sm font-bold">
        <input
          checked={ownerOnly}
          className="mt-1 h-4 w-4 accent-leaf"
          name="owner_only"
          onChange={(event) => setOwnerOnly(event.target.checked)}
          type="checkbox"
        />
        <span>
          Only the owner can read this
          <span className="block text-xs font-semibold text-stone-500">Managers won&apos;t see it.</span>
        </span>
      </label>
      {state.error ? (
        <p className="text-sm font-semibold text-rose-700" role="alert">
          {state.error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <button className="focus-ring flex-1 rounded-lg bg-leaf px-4 py-2.5 font-black text-white disabled:opacity-60" disabled={pending} type="submit">
          {pending ? <Loader2 className="mx-auto animate-spin" size={18} /> : "Send"}
        </button>
        <button className="focus-ring rounded-lg border border-stone-200 px-4 py-2.5 font-bold" onClick={() => setOpenedWith(null)} type="button">
          Close
        </button>
      </div>
    </form>
  );
}

"use client";

import { useActionState } from "react";
import { Check, Loader2, MessageSquare, Send } from "lucide-react";
import { replyFeedbackFromStaffPageAction, type TeamDecisionState } from "@/app/staff/[token]/team-decision-actions";

export type TeamFeedbackCardItem = {
  id: string;
  /** e.g. "Process problem" */
  categoryLabel: string;
  message: string;
  /** Name, or "Anonymous". */
  sender: string;
  ownerOnly: boolean;
  status: string;
  reply: string | null;
  time: string;
};

type StatusOption = { value: string; label: string };

const initial: TeamDecisionState = {};
const inputClass = "focus-ring mt-1 block w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm";
const buttonClass =
  "focus-ring inline-flex items-center justify-center gap-1 rounded-lg bg-leaf px-3 py-2 text-sm font-black text-white disabled:opacity-60";

function FeedbackRow({ token, item, statuses }: { token: string; item: TeamFeedbackCardItem; statuses: ReadonlyArray<StatusOption> }) {
  const [state, formAction, pending] = useActionState(replyFeedbackFromStaffPageAction, initial);
  return (
    <li className="py-3">
      <p className="text-xs font-bold text-stone-500">
        {item.categoryLabel} · {item.sender} · {item.time}
        {item.ownerOnly ? <span className="ml-1 rounded bg-stone-100 px-1.5 py-0.5 text-stone-700">Owners only</span> : null}
      </p>
      <p className="mt-1 whitespace-pre-line text-sm">{item.message}</p>
      {state.success ? null : (
        <form action={formAction} className="mt-2 grid gap-2">
          <input name="token" type="hidden" value={token} />
          <input name="feedback_id" type="hidden" value={item.id} />
          <label className="text-xs font-bold text-stone-700">
            Reply {item.sender === "Anonymous" ? "(they see it on their staff page)" : "(also sent on WhatsApp)"}
            <textarea className={inputClass} defaultValue={item.reply ?? ""} maxLength={500} name="reply" rows={2} />
          </label>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs font-bold text-stone-700">
              Status
              <select className={inputClass} defaultValue={item.status === "new" ? "looking" : item.status} name="status">
                {statuses.map((status) => (
                  <option key={status.value} value={status.value}>
                    {status.label}
                  </option>
                ))}
              </select>
            </label>
            <button className={buttonClass} disabled={pending} type="submit">
              {pending ? <Loader2 className="animate-spin" size={14} /> : <Check size={14} />} Save
            </button>
          </div>
        </form>
      )}
      {state.error ? (
        <p className="mt-2 text-xs font-semibold text-rose-700" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.success ? (
        <div className="mt-2 text-xs" role="status">
          <p className="font-bold text-leaf">{state.success}</p>
          {state.warning ? <p className="mt-1 font-semibold text-amber-800">{state.warning}</p> : null}
          {state.manualWhatsAppUrl ? (
            <a className={`${buttonClass} mt-1`} href={state.manualWhatsAppUrl} rel="noopener noreferrer" target="_blank">
              <Send size={14} /> Send on WhatsApp
            </a>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/** Staff page of a linked owner or manager: open staff messages to reply to. */
export function TeamFeedbackCard({
  token,
  items,
  statuses
}: {
  token: string;
  items: TeamFeedbackCardItem[];
  statuses: ReadonlyArray<StatusOption>;
}) {
  if (items.length === 0) return null;
  return (
    <section aria-label="Staff messages" className="mt-4 rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
      <h2 className="flex items-center gap-2 font-black">
        <MessageSquare size={18} /> Staff messages
        <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs font-black text-stone-700">{items.length}</span>
      </h2>
      <ul className="divide-y divide-stone-100">
        {items.map((item) => (
          <FeedbackRow item={item} key={item.id} statuses={statuses} token={token} />
        ))}
      </ul>
    </section>
  );
}

"use client";

import { SendHorizontal } from "lucide-react";
import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import {
  sendChatMessageAction,
  sendChatQuickReplyAction,
  sendChatTemplateAction,
  type SendChatMessageState
} from "@/app/admin/chats/actions";

function SendButton() {
  const { pending } = useFormStatus();
  return (
    <button
      aria-label={pending ? "Sending…" : "Send"}
      className="focus-ring flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-leaf text-white disabled:opacity-50"
      disabled={pending}
      type="submit"
    >
      <SendHorizontal className={pending ? "animate-pulse" : undefined} size={20} />
    </button>
  );
}

function TemplateButton() {
  const { pending } = useFormStatus();
  return (
    <button
      className="focus-ring shrink-0 rounded-full border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-black text-amber-800 hover:bg-amber-100 disabled:opacity-50"
      disabled={pending}
      type="submit"
    >
      {pending ? "Sending…" : "Send template (paid)"}
    </button>
  );
}

function ClosedWindowActions({ conversationId }: { conversationId: string }) {
  const [state, formAction] = useActionState<SendChatMessageState, FormData>(
    sendChatTemplateAction,
    {}
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3">
        <p className="text-xs font-semibold text-stone-500 sm:text-sm">
          The 24-hour reply window has closed. Send an approved template to
          re-engage (billed per message by WhatsApp), or wait for the customer
          to message again.
        </p>
        <form action={formAction}>
          <input name="conversationId" type="hidden" value={conversationId} />
          <TemplateButton />
        </form>
      </div>
      {state.error ? (
        <p className="text-xs font-bold text-rose-600">{state.error}</p>
      ) : null}
      {state.sentAt ? (
        <p className="text-xs font-bold text-leaf">Template sent.</p>
      ) : null}
    </div>
  );
}

function QuickReplyButtons({ conversationId }: { conversationId: string }) {
  const [state, formAction] = useActionState<SendChatMessageState, FormData>(
    sendChatQuickReplyAction,
    {}
  );
  return (
    <div className="space-y-2">
      <form
        action={formAction}
        className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]"
      >
        <input name="conversationId" type="hidden" value={conversationId} />
        {[
          ["menu", "Send menu"],
          ["hours", "Send hours"],
          ["location", "Send location"]
        ].map(([value, label]) => (
          <button
            className="focus-ring shrink-0 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-black text-stone-600 hover:border-leaf hover:text-leaf"
            key={value}
            name="quickReply"
            type="submit"
            value={value}
          >
            {label}
          </button>
        ))}
      </form>
      {state.error ? (
        <p className="text-xs font-bold text-rose-600">{state.error}</p>
      ) : null}
      {state.sentAt ? (
        <p className="text-xs font-bold text-leaf">Quick reply sent.</p>
      ) : null}
    </div>
  );
}

export function ChatComposer({
  conversationId,
  windowOpen
}: {
  conversationId: string;
  windowOpen: boolean;
}) {
  const [state, formAction] = useActionState<SendChatMessageState, FormData>(
    sendChatMessageAction,
    {}
  );
  const formRef = useRef<HTMLFormElement>(null);

  // Clear the textarea after a successful send (sentAt changes per send).
  useEffect(() => {
    if (state.sentAt) {
      formRef.current?.reset();
    }
  }, [state.sentAt]);

  if (!windowOpen) {
    return (
      <ClosedWindowActions conversationId={conversationId} />
    );
  }

  return (
    <div className="space-y-2">
      <QuickReplyButtons conversationId={conversationId} />
      <form action={formAction} className="space-y-2" ref={formRef}>
        <input name="conversationId" type="hidden" value={conversationId} />
        <div className="flex items-end gap-2">
          <textarea
            className="focus-ring max-h-40 min-h-[44px] w-full resize-none rounded-3xl border-0 bg-white px-4 py-2.5 text-sm shadow-sm [field-sizing:content]"
            maxLength={4096}
            name="body"
            onKeyDown={(event) => {
              // WhatsApp Web: Enter sends, Shift+Enter adds a line. Phones
              // keep Enter as a newline (they have the send button).
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing &&
                window.matchMedia("(pointer: fine)").matches
              ) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="Type a message"
            required
            rows={1}
          />
          <SendButton />
        </div>
        {state.error ? (
          <p className="text-xs font-bold text-rose-600">{state.error}</p>
        ) : null}
      </form>
    </div>
  );
}

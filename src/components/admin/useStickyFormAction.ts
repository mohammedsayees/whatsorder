"use client";

import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useReducer, type FormEvent } from "react";

type FormState = { error?: string; success?: string };

/**
 * On the shifts page (Next 15.5) a refreshed page can arrive and then sit
 * undrawn until anything else on the page updates, which was the dashboard's
 * 15-second poll. Re-rendering the form releases it. Several tries, because
 * the refresh may take a while to arrive.
 */
export const REDRAW_AFTER_MS = [300, 700, 1500, 3000, 6000];

/**
 * useActionState for forms that keep their values when a save is refused.
 *
 * - Submitting through onSubmit, not `action`, stops React resetting the form
 *   afterwards. That reset put a <select> back to its first option while the
 *   component still held the chosen one.
 * - After a successful save the page is refreshed explicitly, so the server
 *   action should not call revalidatePath: a page returned inside the action's
 *   own response could stay undrawn until the dashboard's next poll.
 */
export function useStickyFormAction<State extends FormState>(
  serverAction: (state: Awaited<State>, formData: FormData) => Promise<State>,
  initialState: Awaited<State>
) {
  const router = useRouter();
  const [state, dispatch, pending] = useActionState(serverAction, initialState);
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (!state.success) return;
    router.refresh();
    const timers = REDRAW_AFTER_MS.map((delay) => window.setTimeout(rerender, delay));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [router, state]);
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const formData = new FormData(event.currentTarget);
    // The pressed button's own value, which a plain form post would include.
    const button = (event.nativeEvent as SubmitEvent).submitter;
    if (button instanceof HTMLButtonElement && button.name) formData.set(button.name, button.value);
    startTransition(() => dispatch(formData));
  };
  return [state, onSubmit, pending] as const;
}

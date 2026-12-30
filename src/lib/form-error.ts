/** A refused form save. The form shows the message and keeps what was typed. */
export class FormError extends Error {}

export type FormState = { error?: string; success?: string };

/** Runs a save for useStickyFormAction; redirects pass through. */
export async function formState(save: () => Promise<unknown>): Promise<FormState> {
  try {
    await save();
    return {};
  } catch (error) {
    if (error instanceof FormError) return { error: error.message };
    throw error;
  }
}

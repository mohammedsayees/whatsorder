// lib/ai/menu-ai-limit.ts
//
// Cost guard for the menu AI tools (page extraction, item descriptions,
// Arabic translation). Posters and AI images already have their own caps;
// these didn't. Counts today's recorded Gemini calls for these features in
// ai_usage_events (every call site records one row), so no extra table is
// needed. A whole-menu import of ~150 items with descriptions and translation
// stays well under the cap; the cap only stops runaway or scripted use.

import "server-only";

import type { AiFeature } from "@/lib/ai/usage";
import type { getSupabaseAdmin } from "@/lib/supabase";

type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

/** Menu AI calls per restaurant per UAE day (~US$1–2 at current prices). */
export const MENU_AI_DAILY_CALL_LIMIT = 400;

export const MENU_AI_FEATURES: readonly AiFeature[] = [
  "menu_extract",
  "menu_descriptions",
  "menu_translate"
];

export const MENU_AI_LIMIT_MESSAGE =
  "Today's AI menu limit is reached. It resets at midnight UAE time.";

/** Start of the current UAE (UTC+4) day as an ISO instant. */
export function uaeDayStartIso(now = Date.now()): string {
  const day = new Date(now + 4 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return new Date(`${day}T00:00:00+04:00`).toISOString();
}

export function menuAiAllowed(callsToday: number, limit = MENU_AI_DAILY_CALL_LIMIT): boolean {
  return callsToday < limit;
}

/**
 * Whether this restaurant may make another menu AI call today. Fails closed:
 * if usage can't be read, the call doesn't run (this guard exists to cap
 * spend, same as the poster limiter).
 */
export async function checkMenuAiDailyLimit(
  admin: Admin,
  restaurantId: string,
  now = Date.now()
): Promise<{ allowed: true } | { allowed: false; error: string }> {
  const { count, error } = await admin
    .from("ai_usage_events")
    .select("id", { count: "exact", head: true })
    .eq("restaurant_id", restaurantId)
    .in("feature", [...MENU_AI_FEATURES])
    .gte("created_at", uaeDayStartIso(now));

  if (error) {
    console.error("WhatsOrder menu AI limit check failed", { message: error.message });
    return { allowed: false, error: "AI is unavailable right now. Try again in a minute." };
  }

  return menuAiAllowed(count ?? 0)
    ? { allowed: true }
    : { allowed: false, error: MENU_AI_LIMIT_MESSAGE };
}

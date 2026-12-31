import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { RestaurantAdminSession } from "@/lib/super-admin-auth";
import { hashPin, PIN_LOCK_MINUTES, PIN_MAX_ATTEMPTS, pinMatches } from "@/lib/staff-page-pin";

// One 4-6 digit passcode per restaurant that reveals expected cash. While it
// is set, expected cash never reaches the browser until someone types it, on
// any login. The reveal is a short-lived signed cookie for that login on that
// device. It is signed with the stored passcode hash (random salt, never sent
// to a browser), so changing or removing the passcode ends every reveal.

export const CASH_REVEAL_MINUTES = 5;
export const cashRevealCookieName = "whatsorder_cash_reveal";

type Viewer = Pick<RestaurantAdminSession, "restaurantId" | "userId">;

export type CashPasscodeState = {
  /** The restaurant has a passcode, so expected cash is hidden by default. */
  isSet: boolean;
  /** When this login's reveal ends (ms), or null while hidden. */
  revealedUntil: number | null;
};

export type PasscodeCheck = { ok: true; hash: string } | { ok: false; error: string };

function requireAdmin() {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("The cash passcode is unavailable.");
  return admin;
}

function sign(hash: string, viewer: Viewer, expiresAt: number) {
  return createHmac("sha256", hash)
    .update(`cash-reveal|${viewer.restaurantId}|${viewer.userId}|${expiresAt}`)
    .digest("base64url");
}

export function cashRevealToken(hash: string, viewer: Viewer, expiresAt: number) {
  return `${expiresAt}.${sign(hash, viewer, expiresAt)}`;
}

/** The end of a valid reveal in ms, or null if it is missing, forged or over. */
export function readCashRevealToken(
  token: string | undefined,
  hash: string,
  viewer: Viewer,
  now = Date.now()
): number | null {
  const [expiresText, signature, ...rest] = (token ?? "").split(".");
  if (!signature || rest.length > 0 || !/^\d{13}$/.test(expiresText)) return null;
  const expiresAt = Number(expiresText);
  if (expiresAt <= now) return null;
  const expected = Buffer.from(sign(hash, viewer, expiresAt));
  const actual = Buffer.from(signature);
  return actual.length === expected.length && timingSafeEqual(actual, expected) ? expiresAt : null;
}

async function loadPasscodeHash(restaurantId: string): Promise<string | null> {
  const { data, error } = await requireAdmin()
    .from("restaurant_cash_passcodes")
    .select("passcode_hash")
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  // Never treat a failed read as "no passcode": that would show the figures.
  if (error) throw new Error("The cash passcode could not be loaded.");
  return data ? String(data.passcode_hash) : null;
}

export async function hasCashPasscode(restaurantId: string) {
  return (await loadPasscodeHash(restaurantId)) !== null;
}

export async function getCashPasscodeState(viewer: Viewer): Promise<CashPasscodeState> {
  const hash = await loadPasscodeHash(viewer.restaurantId);
  if (!hash) return { isSet: false, revealedUntil: null };
  const token = (await cookies()).get(cashRevealCookieName)?.value;
  return { isSet: true, revealedUntil: readCashRevealToken(token, hash, viewer) };
}

/** Checks a typed passcode. The try is counted before the check, so parallel guesses can't skip the limit. */
export async function checkCashPasscode(
  restaurantId: string,
  passcode: string,
  now = Date.now()
): Promise<PasscodeCheck> {
  // A typo that can't be a passcode doesn't use up a try.
  if (!/^\d{4,6}$/.test(passcode)) return { ok: false, error: "Enter the 4 to 6 digit passcode." };
  const admin = requireAdmin();
  const { data, error } = await admin
    .rpc("claim_cash_passcode_attempt", { target_restaurant_id: restaurantId })
    .maybeSingle();
  if (error) return { ok: false, error: "The passcode could not be checked. Try again." };
  const attempt = data as {
    passcode_hash: string | null;
    attempts_left: number;
    locked_until: string | null;
  } | null;
  if (!attempt) return { ok: false, error: "No passcode is set. Refresh the page." };
  if (!attempt.passcode_hash) {
    const minutes = Math.max(1, Math.ceil((Date.parse(attempt.locked_until ?? "") - now) / 60_000) || 1);
    return { ok: false, error: `Too many wrong passcodes. Try again in ${minutes} min.` };
  }
  if (await pinMatches(passcode, attempt.passcode_hash)) {
    await admin
      .from("restaurant_cash_passcodes")
      .update({ failed_attempts: 0, locked_until: null })
      .eq("restaurant_id", restaurantId);
    return { ok: true, hash: attempt.passcode_hash };
  }
  const left = Number(attempt.attempts_left);
  return {
    ok: false,
    error: left > 0
      ? `Wrong passcode. ${left} ${left === 1 ? "try" : "tries"} left.`
      : `Wrong passcode. Locked for ${PIN_LOCK_MINUTES} min after ${PIN_MAX_ATTEMPTS} wrong tries.`
  };
}

export async function startCashReveal(viewer: Viewer, hash: string) {
  const maxAge = CASH_REVEAL_MINUTES * 60;
  (await cookies()).set(
    cashRevealCookieName,
    cashRevealToken(hash, viewer, Date.now() + maxAge * 1000),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/admin",
      maxAge
    }
  );
}

export async function endCashReveal() {
  (await cookies()).set(cashRevealCookieName, "", { path: "/admin", maxAge: 0 });
}

/**
 * Saves a passcode. `replace` false only creates the first one: if another
 * login set one meanwhile, it is kept and false is returned.
 */
export async function saveCashPasscode(viewer: Viewer, passcode: string, replace: boolean) {
  const row = {
    restaurant_id: viewer.restaurantId,
    passcode_hash: await hashPin(passcode),
    failed_attempts: 0,
    locked_until: null,
    set_by_user_id: viewer.userId,
    updated_at: new Date().toISOString()
  };
  const table = requireAdmin().from("restaurant_cash_passcodes");
  const { error } = replace
    ? await table.upsert(row, { onConflict: "restaurant_id" })
    : await table.insert(row);
  if (error?.code === "23505") return false;
  if (error) throw new Error("The cash passcode could not be saved.");
  return true;
}

export async function removeCashPasscode(restaurantId: string) {
  const { error } = await requireAdmin()
    .from("restaurant_cash_passcodes")
    .delete()
    .eq("restaurant_id", restaurantId);
  if (error) throw new Error("The cash passcode could not be removed.");
}

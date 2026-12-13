import "server-only";

import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { getSupabaseAdmin } from "@/lib/supabase";

// PIN that an owner types on their staff page before deciding a salary
// advance. The staff page has no login, only a link locked to one phone, so
// money decisions there need something only the owner knows. Each owner sets
// their own PIN while logged in to the dashboard. Stored as a salted scrypt
// hash; too many wrong tries lock it for a while. Service-role only.

const scrypt = promisify(scryptCallback) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;

export const PIN_MAX_ATTEMPTS = 5;
export const PIN_LOCK_MINUTES = 15;
const KEY_LENGTH = 32;

/** Error for a PIN that is too short, too long or too easy to guess; null when it's fine. */
export function newPinError(pin: string): string | null {
  if (!/^\d{4,6}$/.test(pin)) return "Use 4 to 6 digits.";
  if (/^(\d)\1+$/.test(pin)) return "Don't use the same digit for every number.";
  const digits = [...pin].map(Number);
  const steps = new Set(digits.slice(1).map((digit, index) => digit - digits[index]));
  if (steps.size === 1 && (steps.has(1) || steps.has(-1))) return "Don't use a run like 1234 or 4321.";
  return null;
}

export async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(pin, salt, KEY_LENGTH);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function pinMatches(pin: string, stored: string): Promise<boolean> {
  const [scheme, saltB64, hashB64] = stored.split("$");
  if (scheme !== "scrypt" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64");
  if (expected.length !== KEY_LENGTH) return false;
  const actual = await scrypt(pin, Buffer.from(saltB64, "base64"), KEY_LENGTH);
  return timingSafeEqual(actual, expected);
}

function requireAdmin() {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("PIN is unavailable.");
  return admin;
}

type PinRow = { pin_hash: string; failed_attempts: number; locked_until: string | null };

async function loadPin(restaurantId: string, staffId: string): Promise<PinRow | null> {
  const { data, error } = await requireAdmin()
    .from("staff_page_pins")
    .select("pin_hash,failed_attempts,locked_until")
    .eq("restaurant_id", restaurantId)
    .eq("staff_id", staffId)
    .maybeSingle();
  if (error) throw new Error("PIN could not be loaded.");
  return (data as PinRow | null) ?? null;
}

export async function hasStaffPagePin(restaurantId: string, staffId: string): Promise<boolean> {
  return Boolean(await loadPin(restaurantId, staffId));
}

export async function setStaffPagePin(restaurantId: string, staffId: string, pin: string): Promise<void> {
  const { error } = await requireAdmin()
    .from("staff_page_pins")
    .upsert(
      {
        restaurant_id: restaurantId,
        staff_id: staffId,
        pin_hash: await hashPin(pin),
        failed_attempts: 0,
        locked_until: null,
        updated_at: new Date().toISOString()
      },
      { onConflict: "restaurant_id,staff_id" }
    );
  if (error) throw new Error("PIN could not be saved.");
}

export async function clearStaffPagePin(restaurantId: string, staffId: string): Promise<void> {
  const { error } = await requireAdmin()
    .from("staff_page_pins")
    .delete()
    .eq("restaurant_id", restaurantId)
    .eq("staff_id", staffId);
  if (error) throw new Error("PIN could not be removed.");
}

export type PinCheck = { ok: true } | { ok: false; error: string };

/** Check the PIN typed on the staff page, counting wrong tries and locking after too many. */
export async function checkStaffPagePin(
  restaurantId: string,
  staffId: string,
  pin: string,
  now = new Date()
): Promise<PinCheck> {
  const row = await loadPin(restaurantId, staffId);
  if (!row) return { ok: false, error: "Set your PIN in the dashboard first (Staff → your profile)." };
  if (row.locked_until && Date.parse(row.locked_until) > now.getTime()) {
    const minutes = Math.max(1, Math.ceil((Date.parse(row.locked_until) - now.getTime()) / 60_000));
    return { ok: false, error: `Too many wrong PINs. Try again in ${minutes} min.` };
  }
  const admin = requireAdmin();
  if (/^\d{4,6}$/.test(pin) && (await pinMatches(pin, row.pin_hash))) {
    if (row.failed_attempts > 0 || row.locked_until) {
      await admin
        .from("staff_page_pins")
        .update({ failed_attempts: 0, locked_until: null })
        .eq("restaurant_id", restaurantId)
        .eq("staff_id", staffId);
    }
    return { ok: true };
  }
  const attempts = (row.locked_until ? 0 : row.failed_attempts) + 1;
  const lock = attempts >= PIN_MAX_ATTEMPTS;
  await admin
    .from("staff_page_pins")
    .update({
      failed_attempts: lock ? 0 : attempts,
      locked_until: lock ? new Date(now.getTime() + PIN_LOCK_MINUTES * 60_000).toISOString() : null
    })
    .eq("restaurant_id", restaurantId)
    .eq("staff_id", staffId);
  if (lock) return { ok: false, error: `Wrong PIN. Locked for ${PIN_LOCK_MINUTES} min after ${PIN_MAX_ATTEMPTS} wrong tries.` };
  const left = PIN_MAX_ATTEMPTS - attempts;
  return { ok: false, error: `Wrong PIN. ${left} ${left === 1 ? "try" : "tries"} left.` };
}

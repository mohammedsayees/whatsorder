// lib/password-login-limit.ts
//
// Attempt cap for email + password sign-in (restaurant admin and super admin).
// Sign-in runs server-side, so Supabase Auth sees Vercel's address rather than
// the visitor's and its per-IP limit cannot single out a guesser. This counts
// attempts per visitor IP and per email, reusing the WhatsApp-login limiter
// (owner_login_ip_attempts + check_owner_login_ip_rate_limit) under separate
// key namespaces, so the two logins never share a budget. Keys are hashed; no
// raw IP or email is stored, and rows are purged after a day.

import "server-only";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import type { getSupabaseAdmin } from "@/lib/supabase";

type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

export const PASSWORD_LOGIN_WINDOW_SECONDS = 15 * 60;
/** Per visitor IP: stops one machine guessing across many accounts. */
export const PASSWORD_LOGIN_ATTEMPTS_PER_IP = 20;
/** Per email: stops many machines guessing one account. */
export const PASSWORD_LOGIN_ATTEMPTS_PER_EMAIL = 8;

export const PASSWORD_LOGIN_LIMITED_MESSAGE =
  "Too many sign-in attempts. Wait 15 minutes and try again.";
export const PASSWORD_LOGIN_UNAVAILABLE_MESSAGE =
  "Sign-in is temporarily unavailable. Try again in a minute.";

export function passwordLoginKey(kind: "ip" | "email", value: string): string {
  return createHash("sha256")
    .update(`whatsorder-password-login:${kind}:${value.trim().toLowerCase()}`)
    .digest("hex");
}

export async function requestClientIp(): Promise<string> {
  const headerStore = await headers();
  const forwarded = headerStore.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headerStore.get("x-real-ip") || "unknown";
}

async function allowed(admin: Admin, key: string, max: number): Promise<boolean | null> {
  const { data, error } = await admin.rpc("check_owner_login_ip_rate_limit", {
    target_ip_hash: key,
    max_attempts: max,
    window_seconds: PASSWORD_LOGIN_WINDOW_SECONDS
  });
  if (error) {
    console.error("WhatsOrder password login limit failed", error.code);
    return null;
  }
  return data === true;
}

/**
 * Records this sign-in attempt and says whether it may proceed. Checks the IP
 * first; an IP that is over its cap records nothing against the email. Fails
 * closed: if the limiter can't run, sign-in doesn't either.
 */
export async function checkPasswordLoginAttempt(
  admin: Admin,
  input: { ip: string; email: string }
): Promise<{ ok: true } | { ok: false; error: string }> {
  const ipOk = await allowed(admin, passwordLoginKey("ip", input.ip), PASSWORD_LOGIN_ATTEMPTS_PER_IP);
  if (ipOk === null) return { ok: false, error: PASSWORD_LOGIN_UNAVAILABLE_MESSAGE };
  if (!ipOk) return { ok: false, error: PASSWORD_LOGIN_LIMITED_MESSAGE };

  const emailOk = await allowed(
    admin,
    passwordLoginKey("email", input.email),
    PASSWORD_LOGIN_ATTEMPTS_PER_EMAIL
  );
  if (emailOk === null) return { ok: false, error: PASSWORD_LOGIN_UNAVAILABLE_MESSAGE };
  if (!emailOk) return { ok: false, error: PASSWORD_LOGIN_LIMITED_MESSAGE };

  return { ok: true };
}

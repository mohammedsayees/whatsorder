"use server";

import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { accessTokenCookieName, activeRestaurantCookieName, longSessionCookieName,
  refreshCookieMaxAgeSeconds, refreshTokenCookieName } from "@/lib/auth-cookies";
import { requestClientIp } from "@/lib/password-login-limit";
import { createPasswordSetupToken, hashPasswordSetupToken, passwordSetupCookieName,
  passwordSetupLifetimeMs } from "@/lib/password-setup";
import { getPublicAppUrl } from "@/lib/super-admin-data";
import { createEmailTrialClient, getSupabaseAdmin } from "@/lib/supabase";
import { parseStaffRegistration, STAFF_PENDING, type StaffSignupError } from "@/lib/staff-registration";

const options = { secure: process.env.NODE_ENV === "production", httpOnly: true, sameSite: "lax" as const };
const pendingOptions = { ...options, path: "/staff/start" };


function fail(message: StaffSignupError): never {
  redirect("/staff/start?error=" + encodeURIComponent(message));
}

export async function requestStaffTrial(form: FormData) {
  const details = parseStaffRegistration(Object.fromEntries(form));
  if (!details) fail("invalid");
  const admin = getSupabaseAdmin();
  const verifier = { value: "" };
  const auth = createEmailTrialClient(verifier);
  if (!admin || !auth) fail("unavailable");
  const ip = await requestClientIp();
  for (const [key, limit] of [[`ip:${ip}`, 10], [`email:${details.email}`, 3]] as const) {
    const { data, error } = await admin.rpc("check_owner_login_ip_rate_limit", {
      target_ip_hash: createHash("sha256").update("staff-trial:" + key).digest("hex"),
      max_attempts: limit, window_seconds: 900
    });
    if (error) fail("unavailable");
    if (data !== true) fail("limited");
  }
  const { error } = await auth.auth.signInWithOtp({
    email: details.email,
    options: { shouldCreateUser: true, emailRedirectTo: getPublicAppUrl() + "/staff/start" }
  });
  if (error || !verifier.value) fail("send");
  (await cookies()).set(STAFF_PENDING, JSON.stringify({ ...details, verifier: verifier.value }),
    { ...pendingOptions, maxAge: 1800 });
  redirect("/staff/start?sent=1");
}

export async function finishStaffTrial(form: FormData) {
  const jar = await cookies();
  const code = String(form.get("code") ?? "");
  let pending;
  try { pending = JSON.parse(jar.get(STAFF_PENDING)?.value ?? ""); } catch { fail("expired"); }
  const details = parseStaffRegistration(pending);
  if (!details || typeof pending.verifier !== "string" || !pending.verifier || !code || code.length > 512) fail("expired");
  const admin = getSupabaseAdmin();
  const auth = createEmailTrialClient({ value: pending.verifier });
  if (!admin || !auth) fail("unavailable");
  const { data, error } = await auth.auth.exchangeCodeForSession(code);
  const session = data?.session;
  if (error || !session?.user.email_confirmed_at || session.user.email?.toLowerCase() !== details.email) fail("expired");
  jar.set(STAFF_PENDING, "", { ...pendingOptions, maxAge: 0 });

  const token = createPasswordSetupToken();
  const { data: workspace, error: dbError } = await admin.rpc("open_staff_trial", {
    verified_user: session.user.id, verified_email: details.email,
    business_name: details.business, contact_name: details.owner, contact_mobile: details.mobile,
    setup_hash: hashPasswordSetupToken(token)
  });
  if (workspace?.invite) fail("invite");
  if (dbError || !workspace?.id) fail("retry");
  const long = { ...options, path: "/", maxAge: refreshCookieMaxAgeSeconds(false) };
  jar.delete(longSessionCookieName);
  jar.set(accessTokenCookieName, session.access_token, { ...long, maxAge: session.expires_in });
  jar.set(refreshTokenCookieName, session.refresh_token, long);
  jar.set(activeRestaurantCookieName, workspace.id, long);
  if (workspace.setup) {
    jar.set(passwordSetupCookieName, token, { ...long, maxAge: passwordSetupLifetimeMs / 1000 });
    redirect("/auth/setup-password?verified=1");
  }
  redirect("/admin/staff");
}

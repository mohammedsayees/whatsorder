"use server";

import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { accessTokenCookieName, activeRestaurantCookieName, longSessionCookieName,
  refreshCookieMaxAgeSeconds, refreshTokenCookieName } from "@/lib/auth-cookies";
import { isRestaurantAdminAccessAllowed } from "@/lib/security";
import { requestClientIp } from "@/lib/password-login-limit";
import { createPasswordSetupToken, hashPasswordSetupToken, passwordSetupCookieName,
  passwordSetupLifetimeMs } from "@/lib/password-setup";
import { getPublicAppUrl } from "@/lib/super-admin-data";
import { createStaffPkceClient, getSupabaseAdmin } from "@/lib/supabase";
import { parseStaffContact, parseStaffRegistration, STAFF_PENDING, type StaffSignupError } from "@/lib/staff-registration";

const options = { secure: process.env.NODE_ENV === "production", httpOnly: true, sameSite: "lax" as const };
const pendingOptions = { ...options, path: "/staff/start" };


function fail(message: StaffSignupError): never {
  redirect("/staff/start?error=" + encodeURIComponent(message));
}

export async function startGoogleLogin() {
  return beginGoogle(null);
}

export async function startGoogleTrial(form: FormData) {
  const contact = parseStaffContact(Object.fromEntries(form));
  if (!contact) fail("contact");
  return beginGoogle(contact);
}

async function beginGoogle(contact: ReturnType<typeof parseStaffContact>) {
  const verifier = { value: "" };
  const auth = createStaffPkceClient(verifier);
  if (!auth) fail("unavailable");
  const { data, error } = await auth.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: getPublicAppUrl() + "/staff/start",
      skipBrowserRedirect: true,
      queryParams: { prompt: "select_account" }
    }
  });
  if (error || !data.url || !verifier.value) fail("google");
  (await cookies()).set(STAFF_PENDING, JSON.stringify({
    ...contact, mode: contact ? "google-trial" : "google-login", verifier: verifier.value
  }), { ...pendingOptions, maxAge: 1800 });
  redirect(data.url);
}

async function limitSignup(email: string, prefix: string) {
  const admin = getSupabaseAdmin();
  if (!admin) fail("unavailable");
  const ip = await requestClientIp();
  for (const [key, limit] of [[`ip:${ip}`, 10], [`email:${email}`, 3]] as const) {
    const { data, error } = await admin.rpc("check_owner_login_ip_rate_limit", {
      target_ip_hash: createHash("sha256").update(prefix + key).digest("hex"),
      max_attempts: limit, window_seconds: 900
    });
    if (error) fail("unavailable");
    if (data !== true) fail("limited");
  }
}

export async function requestStaffTrial(form: FormData) {
  const details = parseStaffRegistration(Object.fromEntries(form));
  if (!details) fail("invalid");
  const admin = getSupabaseAdmin();
  const verifier = { value: "" };
  const auth = createStaffPkceClient(verifier);
  if (!admin || !auth) fail("unavailable");
  await limitSignup(details.email, "staff-trial:");
  const { error } = await auth.auth.signInWithOtp({
    email: details.email,
    options: { shouldCreateUser: true, emailRedirectTo: getPublicAppUrl() + "/staff/start" }
  });
  if (error?.code === "over_email_send_rate_limit") fail("quota");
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
  const login = pending?.mode === "google-login";
  const google = login || pending?.mode === "google-trial";
  if (typeof pending?.verifier !== "string" || !pending.verifier || !code || code.length > 512) fail("expired");
  const admin = getSupabaseAdmin();
  const auth = createStaffPkceClient({ value: pending.verifier });
  if (!admin || !auth) fail("unavailable");
  const { data, error } = await auth.auth.exchangeCodeForSession(code);
  const session = data?.session;
  const email = session?.user.email?.trim().toLowerCase();
  if (error || !session?.user.email_confirmed_at || !email) fail(google ? "google" : "expired");
  if (google && !session.user.identities?.some(identity =>
    identity.provider === "google" && identity.identity_data?.email_verified === true &&
    identity.identity_data?.email?.toLowerCase() === email
  )) fail("google");
  jar.set(STAFF_PENDING, "", { ...pendingOptions, maxAge: 0 });

  const long = { ...options, path: "/", maxAge: refreshCookieMaxAgeSeconds(false) };
  const saveSession = (restaurantId?: string) => {
    jar.delete(longSessionCookieName);
    jar.delete(passwordSetupCookieName);
    jar.set(accessTokenCookieName, session.access_token, { ...long, maxAge: session.expires_in });
    jar.set(refreshTokenCookieName, session.refresh_token, long);
    if (restaurantId) jar.set(activeRestaurantCookieName, restaurantId, long);
    else jar.delete(activeRestaurantCookieName);
  };

  // Sign-in never provisions a workspace or accepts an outstanding invitation.
  if (login) {
    const { data: snapshot, error: lookupError } = await admin.rpc("get_restaurant_admin_session_snapshot", {
      target_user_id: session.user.id, selected_restaurant_id: null
    });
    if (lookupError) fail("unavailable");
    if (snapshot?.membership_count > 1) {
      saveSession();
      redirect("/select-restaurant");
    }
    if (!snapshot?.membership?.restaurant_id || !snapshot.restaurant ||
        !isRestaurantAdminAccessAllowed(snapshot.restaurant.status)) fail("missing");
    saveSession(snapshot.membership.restaurant_id);
    redirect(snapshot.restaurant.staff_only ? "/admin/staff" : "/admin");
  }

  // For Google, trust only the confirmed email from the server-side exchange.
  const details = parseStaffRegistration(google ? { ...pending, email } : pending);
  if (!details || details.email !== email) fail("expired");
  if (google) await limitSignup(email, "staff-google:");
  const token = createPasswordSetupToken();
  const { data: workspace, error: dbError } = await admin.rpc("open_staff_trial", {
    verified_user: session.user.id, verified_email: details.email,
    business_name: details.business, contact_name: details.owner, contact_mobile: details.mobile,
    setup_hash: hashPasswordSetupToken(token)
  });
  if (workspace?.invite) fail("invite");
  if (dbError || !workspace?.id) fail("retry");
  saveSession(workspace.id);
  if (workspace.setup && !google) {
    jar.set(passwordSetupCookieName, token, { ...long, maxAge: passwordSetupLifetimeMs / 1000 });
    redirect("/auth/setup-password?verified=1");
  }
  redirect("/admin/staff");
}

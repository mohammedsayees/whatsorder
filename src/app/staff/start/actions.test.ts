import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { STAFF_PENDING, parseStaffRegistration } from "@/lib/staff-registration";
import { finishStaffTrial, requestStaffTrial, startGoogleTrial, startGoogleLogin } from "./actions";
import { activeRestaurantCookieName } from "@/lib/auth-cookies";
import { passwordSetupCookieName } from "@/lib/password-setup";

const jar = new Map<string, string>();
const rpc = vi.fn();
vi.mock("next/headers", () => ({ cookies: async () => ({
  get: (key: string) => ({ value: jar.get(key) }),
  set: (key: string, value: string) => jar.set(key, value),
  delete: (key: string) => jar.delete(key)
}) }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(url); } }));
vi.mock("@/lib/super-admin-data", () => ({ getPublicAppUrl: () => "https://pilot.test" }));
vi.mock("@/lib/password-login-limit", () => ({ requestClientIp: () => "127.0.0.1" }));
vi.mock("@/lib/supabase", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/supabase")>(),
  getSupabaseAdmin: () => ({ rpc })
}));

const details = { business: "Cafe One", owner: "Owner One", email: "Owner@Example.test", mobile: "050 000 0000" };
function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}
let address = "owner@example.test";
let challenge = "";
let googleEmail = "";
beforeEach(() => {
  jar.clear();
  address = "owner@example.test";
  challenge = "";
  googleEmail = "";
  rpc.mockReset().mockImplementation(async name => ({
    data: name === "open_staff_trial" ? { id: "cafe", setup: true } : true
  }));
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "dummy");
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (String(url).includes("/auth/v1/otp")) {
      expect(new URL(url).searchParams.get("redirect_to")).toBe("https://pilot.test/staff/start");
      expect(body.code_challenge_method).toBe("s256");
      challenge = body.code_challenge;
      return Response.json({});
    }
    expect(String(url)).toContain("grant_type=pkce");
    expect(createHash("sha256").update(body.code_verifier).digest("base64url")).toBe(challenge);
    return Response.json({
      access_token: "test-access", refresh_token: "test-refresh", expires_in: 3600, token_type: "bearer",
      user: { id: "owner-id", email: address, email_confirmed_at: new Date().toISOString(),
        identities: googleEmail ? [{ provider: "google", identity_data: { email: googleEmail, email_verified: true } }] : [] }
    });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("validates names and UAE numbers including Arabic digits", () => {
  expect(parseStaffRegistration({ ...details, mobile: "٠٥٠٠٠٠٠٠٠٠" })?.mobile).toBe("971500000000");
  expect(parseStaffRegistration({ ...details, mobile: "+14155550100" })).toBeNull();
  expect(parseStaffRegistration({ ...details, business: "  " })).toBeNull();
});

it("starts only after a matching PKCE exchange and stores only the password proof hash in SQL", async () => {
  await expect(requestStaffTrial(form(details))).rejects.toThrow("/staff/start?sent=1");
  expect(rpc).toHaveBeenCalledTimes(2);
  expect(jar.get(STAFF_PENDING)).toBeTruthy();
  await expect(finishStaffTrial(form({ code: "one-use" }))).rejects.toThrow("/auth/setup-password?verified=1");
  expect(rpc).toHaveBeenLastCalledWith("open_staff_trial", expect.objectContaining({
    verified_user: "owner-id", verified_email: "owner@example.test", contact_mobile: "971500000000",
    setup_hash: createHash("sha256").update(jar.get(passwordSetupCookieName)!).digest("hex")
  }));
  expect(jar.get(activeRestaurantCookieName)).toBe("cafe");
  await expect(finishStaffTrial(form({ code: "one-use" }))).rejects.toThrow("/staff/start?error=");
  expect(rpc).toHaveBeenCalledTimes(3);
});

it("does not create a workspace on another device or for a different address", async () => {
  await expect(finishStaffTrial(form({ code: "bad" }))).rejects.toThrow("/staff/start?error=");
  expect(fetch).not.toHaveBeenCalled();
  await expect(requestStaffTrial(form(details))).rejects.toThrow("sent=1");
  address = "other@example.test";
  await expect(finishStaffTrial(form({ code: "different" }))).rejects.toThrow("/staff/start?error=");
  expect(rpc).toHaveBeenCalledTimes(2);
});

it("stops before sending email when rate limited", async () => {
  rpc.mockResolvedValueOnce({ data: false });
  await expect(requestStaffTrial(form(details))).rejects.toThrow("error=limited");
  expect(fetch).not.toHaveBeenCalled();
});

async function googleRedirect(login = false) {
  const result = await (login ? startGoogleLogin() : startGoogleTrial(form({ ...details, email: "ignore@example.test" })))
    .catch((error: Error) => error.message);
  const url = new URL(String(result));
  expect(url.origin + url.pathname).toBe("https://project.supabase.co/auth/v1/authorize");
  expect(url.searchParams.get("provider")).toBe("google");
  expect(url.searchParams.get("redirect_to")).toBe("https://pilot.test/staff/start");
  expect(url.searchParams.get("code_challenge_method")).toBe("s256");
  challenge = url.searchParams.get("code_challenge")!;
  expect(challenge).toBeTruthy();
  expect(result).not.toContain("example.test");
  expect(fetch).not.toHaveBeenCalled();
  googleEmail = address;
}

it("uses the Google identity, bypasses email and password setup and consumes the verifier once", async () => {
  await googleRedirect();
  await expect(finishStaffTrial(form({code:"oauth"}))).rejects.toThrow("/admin/staff");
  expect(rpc).toHaveBeenCalledWith("open_staff_trial", expect.objectContaining({
    verified_user: "owner-id", verified_email: address, business_name: details.business
  }));
  expect(jar.get(activeRestaurantCookieName)).toBe("cafe");
  expect(jar.has(passwordSetupCookieName)).toBe(false);
  await expect(finishStaffTrial(form({code:"oauth"}))).rejects.toThrow("expired");
  expect(rpc).toHaveBeenCalledTimes(3);
});

it("rejects invalid signup details before starting Google", async () => {
  await expect(startGoogleTrial(form({...details, mobile:"123"}))).rejects.toThrow("error=contact");
  expect(jar.size).toBe(0);
});

it.each(["", "different@example.test"])("rejects missing or mismatched Google identities (%s)", async email => {
  await googleRedirect();
  googleEmail = email;
  await expect(finishStaffTrial(form({code:"oauth"}))).rejects.toThrow("error=google");
  expect(rpc).not.toHaveBeenCalled();
  expect(jar.has(activeRestaurantCookieName)).toBe(false);
});

it.each([
  [{membership_count: 1, membership:{restaurant_id:"cafe"}, restaurant:{staff_only:true}}, "/admin/staff"],
  [{membership_count: 2}, "/select-restaurant"],
  [{membership_count: 0}, "error=missing"]
] as const)("checks accepted memberships without starting a trial on login", async (snapshot, destination) => {
  await googleRedirect(true);
  rpc.mockResolvedValueOnce({data:snapshot});
  await expect(finishStaffTrial(form({code:"login"}))).rejects.toThrow(destination);
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(rpc).toHaveBeenCalledWith("get_restaurant_admin_session_snapshot", {
    target_user_id:"owner-id", selected_restaurant_id:null
  });
});

it("reports the provider email quota separately", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({
    error_code: "over_email_send_rate_limit", msg: "email rate limit exceeded"
  }, { status:429 }));
  await expect(requestStaffTrial(form(details))).rejects.toThrow("error=quota");
});

it("stops Google signup before provisioning if the separate trial limit is reached", async () => {
  await googleRedirect();
  rpc.mockResolvedValueOnce({ data: false });
  await expect(finishStaffTrial(form({code:"oauth"}))).rejects.toThrow("error=limited");
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(jar.has(activeRestaurantCookieName)).toBe(false);
});

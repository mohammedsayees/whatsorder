import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { STAFF_PENDING, parseStaffRegistration } from "@/lib/staff-registration";
import { finishStaffTrial, requestStaffTrial } from "./actions";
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
beforeEach(() => {
  jar.clear();
  address = "owner@example.test";
  challenge = "";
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
      user: { id: "owner-id", email: address, email_confirmed_at: new Date().toISOString() }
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

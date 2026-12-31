import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
const cookieJar = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (cookieJar.value === undefined ? undefined : { value: cookieJar.value })
  })
}));

import {
  cashRevealToken,
  checkCashPasscode,
  getCashPasscodeState,
  readCashRevealToken
} from "@/lib/cash-passcode";
import { cashVisibility } from "@/lib/shift-data";
import { hashPin } from "@/lib/staff-page-pin";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { RestaurantAdminSession } from "@/lib/super-admin-auth";

const viewer = { restaurantId: "r1", userId: "u1" };
const now = 1_800_000_000_000;

function database(input: { attempt?: unknown; error?: unknown; hash?: string | null }) {
  const updates: unknown[] = [];
  const query: Record<string, unknown> = {
    eq: () => query,
    select: () => query,
    update: (values: unknown) => { updates.push(values); return query; },
    maybeSingle: async () => ({
      data: input.hash ? { passcode_hash: input.hash } : null,
      error: input.error ?? null
    }),
    then: (done: (value: unknown) => void) => done({ error: null })
  };
  vi.mocked(getSupabaseAdmin).mockReturnValue({
    from: () => query,
    rpc: () => ({
      maybeSingle: async () => ({ data: input.attempt ?? null, error: input.error ?? null })
    })
  } as never);
  return updates;
}

describe("cash reveal token", () => {
  const token = cashRevealToken("hash-a", viewer, now + 1000);

  it("works only for the same login, restaurant and passcode, until it ends", () => {
    expect(readCashRevealToken(token, "hash-a", viewer, now)).toBe(now + 1000);
    expect(readCashRevealToken(token, "hash-a", viewer, now + 1000)).toBeNull();
    expect(readCashRevealToken(token, "hash-b", viewer, now)).toBeNull();
    expect(readCashRevealToken(token, "hash-a", { ...viewer, userId: "u2" }, now)).toBeNull();
    expect(readCashRevealToken(token, "hash-a", { ...viewer, restaurantId: "r2" }, now)).toBeNull();
  });

  it("can't be stretched or forged", () => {
    const signature = token.split(".")[1];
    expect(readCashRevealToken(`${now + 9_000_000}.${signature}`, "hash-a", viewer, now)).toBeNull();
    for (const bad of [undefined, "", "abc", `${now + 1000}.`, `${token}.x`]) {
      expect(readCashRevealToken(bad, "hash-a", viewer, now)).toBeNull();
    }
  });
});

describe("getCashPasscodeState", () => {
  beforeEach(() => { cookieJar.value = undefined; });

  it("reports no passcode, hidden, and revealed", async () => {
    database({ hash: null });
    expect(await getCashPasscodeState(viewer)).toEqual({ isSet: false, revealedUntil: null });
    database({ hash: "hash-a" });
    expect(await getCashPasscodeState(viewer)).toEqual({ isSet: true, revealedUntil: null });
    const until = Date.now() + 60_000;
    cookieJar.value = cashRevealToken("hash-a", viewer, until);
    expect(await getCashPasscodeState(viewer)).toEqual({ isSet: true, revealedUntil: until });
  });

  it("fails rather than showing the figures when the passcode can't be read", async () => {
    database({ error: { message: "down" } });
    await expect(getCashPasscodeState(viewer)).rejects.toThrow();
  });
});

describe("checkCashPasscode", () => {
  it("accepts the right passcode and clears the tries", async () => {
    const hash = await hashPin("2580");
    const updates = database({ attempt: { passcode_hash: hash, attempts_left: 0, locked_until: "x" } });
    expect(await checkCashPasscode("r1", "2580", now)).toEqual({ ok: true, hash });
    expect(updates).toEqual([{ failed_attempts: 0, locked_until: null }]);
  });

  it("says how many tries are left, then that it is locked", async () => {
    const hash = await hashPin("2580");
    database({ attempt: { passcode_hash: hash, attempts_left: 1, locked_until: null } });
    expect(await checkCashPasscode("r1", "9999", now)).toEqual({ ok: false, error: "Wrong passcode. 1 try left." });
    database({ attempt: { passcode_hash: hash, attempts_left: 0, locked_until: "x" } });
    expect(await checkCashPasscode("r1", "9999", now)).toEqual({
      ok: false, error: "Wrong passcode. Locked for 15 min after 5 wrong tries."
    });
    database({ attempt: { passcode_hash: null, attempts_left: 0, locked_until: new Date(now + 600_000).toISOString() } });
    expect(await checkCashPasscode("r1", "2580", now)).toEqual({
      ok: false, error: "Too many wrong passcodes. Try again in 10 min."
    });
  });
});

describe("cashVisibility", () => {
  const see = (role: string, options: {
    blind?: boolean; canManage?: boolean; declared?: boolean; revealed?: boolean; set?: boolean;
  } = {}) => cashVisibility({
    canManage: options.canManage ?? true,
    countDeclared: options.declared ?? false,
    passcode: { isSet: options.set ?? false, revealedUntil: options.revealed ? now : null },
    session: { role, restaurant: { blind_cash_count: options.blind ?? true } } as unknown as
      Pick<RestaurantAdminSession, "role" | "restaurant">
  });

  it("without a passcode works as before", () => {
    expect(see("manager")).toEqual({ cashHidden: false, countFirst: false });
    expect(see("staff")).toEqual({ cashHidden: true, countFirst: true });
    expect(see("staff", { declared: true })).toEqual({ cashHidden: false, countFirst: false });
    expect(see("staff", { blind: false })).toEqual({ cashHidden: false, countFirst: false });
  });

  it("with a passcode hides it from every login and makes everyone count first", () => {
    for (const role of ["staff", "manager", "owner", "restaurant_admin"]) {
      expect(see(role, { set: true, blind: false })).toEqual({ cashHidden: true, countFirst: true });
    }
  });

  it("a reveal shows the figures but doesn't skip the locked count", () => {
    expect(see("owner", { set: true, revealed: true })).toEqual({ cashHidden: false, countFirst: true });
  });

  it("a locked count shows the difference only to people who can close the shift", () => {
    expect(see("staff", { set: true, declared: true })).toEqual({ cashHidden: false, countFirst: false });
    expect(see("staff", { set: true, declared: true, canManage: false }).cashHidden).toBe(true);
  });
});

describe("the migration", () => {
  const sql = readFileSync(
    resolve(process.cwd(), "supabase/migrations/20270129090000_cash_passcode_and_checks.sql"), "utf8"
  );
  it("keeps both tables away from browser roles and checks append-only", () => {
    expect(sql).not.toMatch(/create policy/i);
    expect(sql).toContain("revoke all on table public.restaurant_cash_passcodes from public, anon, authenticated;");
    expect(sql).toContain("revoke all on table public.shift_cash_checks from public, anon, authenticated, service_role;");
    expect(sql).toContain("grant select on table public.shift_cash_checks to service_role;");
  });
});

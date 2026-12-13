import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));

import { getSupabaseAdmin } from "@/lib/supabase";
import { checkStaffPagePin, hashPin, newPinError, pinMatches } from "./staff-page-pin";

describe("newPinError", () => {
  it("accepts 4 to 6 digits that aren't trivial", () => {
    expect(newPinError("2580")).toBeNull();
    expect(newPinError("193746")).toBeNull();
  });

  it("refuses short, long, non-digit and guessable PINs", () => {
    for (const pin of ["123", "1234567", "12a4", "", "1111", "000000", "1234", "4321", "56789"]) {
      expect(newPinError(pin)).toBeTruthy();
    }
  });
});

describe("hashPin", () => {
  it("salts every hash and only matches the right PIN", async () => {
    const first = await hashPin("2580");
    const second = await hashPin("2580");
    expect(first).toMatch(/^scrypt\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(first).not.toBe(second);
    expect(await pinMatches("2580", first)).toBe(true);
    expect(await pinMatches("2581", first)).toBe(false);
    expect(await pinMatches("2580", "plain$2580")).toBe(false);
  });
});

describe("checkStaffPagePin", () => {
  let row: { pin_hash: string; failed_attempts: number; locked_until: string | null } | null;
  const updates: Array<Record<string, unknown>> = [];
  const now = new Date("2026-12-13T10:00:00Z");

  beforeEach(() => {
    updates.length = 0;
    vi.mocked(getSupabaseAdmin).mockReturnValue({
      from: () => {
        const builder: Record<string, unknown> = {};
        builder.select = () => builder;
        builder.eq = () => builder;
        builder.maybeSingle = () => Promise.resolve({ data: row, error: null });
        builder.update = (values: Record<string, unknown>) => {
          updates.push(values);
          return builder;
        };
        builder.then = (resolve: (value: unknown) => void) => resolve({ error: null });
        return builder;
      }
    } as never);
  });

  it("asks for a PIN to be set first", async () => {
    row = null;
    expect(await checkStaffPagePin("r", "s", "2580", now)).toEqual({
      ok: false,
      error: "Set your PIN in the dashboard first (Staff → your profile)."
    });
  });

  it("accepts the right PIN and clears earlier wrong tries", async () => {
    row = { pin_hash: await hashPin("2580"), failed_attempts: 2, locked_until: null };
    expect(await checkStaffPagePin("r", "s", "2580", now)).toEqual({ ok: true });
    expect(updates).toEqual([{ failed_attempts: 0, locked_until: null }]);
  });

  it("counts wrong tries", async () => {
    row = { pin_hash: await hashPin("2580"), failed_attempts: 1, locked_until: null };
    expect(await checkStaffPagePin("r", "s", "9999", now)).toEqual({ ok: false, error: "Wrong PIN. 3 tries left." });
    expect(updates).toEqual([{ failed_attempts: 2, locked_until: null }]);
  });

  it("locks for 15 minutes on the fifth wrong try", async () => {
    row = { pin_hash: await hashPin("2580"), failed_attempts: 4, locked_until: null };
    const result = await checkStaffPagePin("r", "s", "9999", now);
    expect(result.ok).toBe(false);
    expect(updates).toEqual([{ failed_attempts: 0, locked_until: "2026-12-13T10:15:00.000Z" }]);
  });

  it("refuses even the right PIN while locked", async () => {
    row = { pin_hash: await hashPin("2580"), failed_attempts: 0, locked_until: "2026-12-13T10:10:00Z" };
    expect(await checkStaffPagePin("r", "s", "2580", now)).toEqual({ ok: false, error: "Too many wrong PINs. Try again in 10 min." });
    expect(updates).toEqual([]);
  });
});

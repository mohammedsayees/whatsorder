import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));

import { countSentToday, feedbackReceiptHash, findFeedbackRecipient, getMyFeedback } from "@/lib/staff-feedback-data";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const ali = "63000000-0000-4000-8000-000000000001";
const sara = "63000000-0000-4000-8000-000000000002";

type Row = Record<string, unknown>;

/** Named queries filter on staff_id; anonymous ones on anonymous = true. */
function fakeAdmin(rows: { named: Row[]; anonymous: Row[] }) {
  const from = vi.fn(() => {
    const filters = new Map<string, unknown>();
    let head = false;
    const builder: Record<string, unknown> = {};
    builder.select = (_columns: string, options?: { head?: boolean }) => {
      head = Boolean(options?.head);
      return builder;
    };
    for (const name of ["eq", "gte", "order", "limit"]) {
      builder[name] = (column: string, value: unknown) => {
        if (name === "eq") filters.set(column, value);
        return builder;
      };
    }
    builder.then = (resolve: (value: unknown) => unknown) => {
      const data = filters.get("anonymous") === true ? rows.anonymous : rows.named;
      return Promise.resolve(head ? { count: data.length, error: null } : { data, error: null }).then(resolve);
    };
    return builder;
  });
  vi.mocked(getSupabaseAdmin).mockReturnValue({ from } as never);
}

const anon = (staffId: string, id: string, created_at = "2026-12-09T00:00:00.000Z") => ({
  id,
  staff_id: null,
  anonymous: true,
  receipt_hash: feedbackReceiptHash(staffId, id),
  category: "complaint",
  message: `from ${staffId === ali ? "ali" : "sara"}`,
  owner_only: false,
  status: "new",
  reply: null,
  created_at
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("STAFF_FEEDBACK_SECRET", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("feedbackReceiptHash", () => {
  it("is fixed for a person and message, and differs across messages and people", () => {
    const one = feedbackReceiptHash(ali, "93000000-0000-4000-8000-000000000001");
    expect(one).toMatch(/^[0-9a-f]{64}$/);
    expect(feedbackReceiptHash(ali, "93000000-0000-4000-8000-000000000001")).toBe(one);
    // Unlinkable: the same person's two messages don't share a hash.
    expect(feedbackReceiptHash(ali, "93000000-0000-4000-8000-000000000002")).not.toBe(one);
    expect(feedbackReceiptHash(sara, "93000000-0000-4000-8000-000000000001")).not.toBe(one);
  });

  it("depends on the server key", () => {
    const derived = feedbackReceiptHash(ali, "x");
    vi.stubEnv("STAFF_FEEDBACK_SECRET", "s".repeat(32));
    expect(feedbackReceiptHash(ali, "x")).not.toBe(derived);
  });
});

describe("getMyFeedback", () => {
  it("returns the person's named and anonymous messages only, without the receipt, newest first", async () => {
    fakeAdmin({
      named: [{ id: "n1", staff_id: ali, anonymous: false, created_at: "2026-12-08T09:00:00Z" }],
      anonymous: [
        anon(ali, "93000000-0000-4000-8000-000000000001"),
        anon(sara, "93000000-0000-4000-8000-000000000002"),
        { ...anon(ali, "93000000-0000-4000-8000-000000000003"), receipt_hash: "0".repeat(64) }
      ]
    });

    const mine = await getMyFeedback(restaurantId, ali, new Date("2026-12-09T12:00:00Z"));

    expect(mine.map((row) => row.id)).toEqual(["93000000-0000-4000-8000-000000000001", "n1"]);
    expect(mine[0]).not.toHaveProperty("receipt_hash");
  });
});

describe("countSentToday", () => {
  it("adds anonymous messages that belong to this person", async () => {
    fakeAdmin({
      named: [{ id: "n1" }, { id: "n2" }],
      anonymous: [anon(ali, "93000000-0000-4000-8000-000000000001"), anon(sara, "93000000-0000-4000-8000-000000000002")]
    });
    expect(await countSentToday(restaurantId, ali, "2026-12-09T00:00:00.000Z")).toBe(3);
  });
});

describe("findFeedbackRecipient", () => {
  function single(row: Row | null, staff: Row[]) {
    const from = vi.fn((table: string) => {
      const builder: Record<string, unknown> = {};
      for (const name of ["select", "eq", "limit"]) builder[name] = () => builder;
      builder.maybeSingle = () => Promise.resolve({ data: row, error: null });
      builder.then = (resolve: (value: unknown) => unknown) =>
        Promise.resolve(table === "staff_members" ? { data: staff, error: null } : { data: null, error: null }).then(resolve);
      return builder;
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue({ from } as never);
  }

  it("returns the named sender", async () => {
    single({ id: "f1", staff_id: ali, anonymous: false, receipt_hash: null }, []);
    expect(await findFeedbackRecipient(restaurantId, "f1")).toBe(ali);
  });

  it("finds the anonymous sender among the restaurant's staff by receipt", async () => {
    const id = "93000000-0000-4000-8000-000000000009";
    single({ id, staff_id: null, anonymous: true, receipt_hash: feedbackReceiptHash(sara, id) }, [{ id: ali }, { id: sara }]);
    expect(await findFeedbackRecipient(restaurantId, id)).toBe(sara);
  });

  it("returns nobody when no receipt matches or the message is gone", async () => {
    single({ id: "f2", staff_id: null, anonymous: true, receipt_hash: "0".repeat(64) }, [{ id: ali }]);
    expect(await findFeedbackRecipient(restaurantId, "f2")).toBeNull();
    single(null, []);
    expect(await findFeedbackRecipient(restaurantId, "f3")).toBeNull();
  });
});

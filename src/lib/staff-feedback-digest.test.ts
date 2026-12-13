import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { sendStaffAlert } from "@/lib/staff-alerts";
import { getLateRules } from "@/lib/staff-attendance-data";
import { DEFAULT_LATE_RULES } from "@/lib/staff-late";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/public-app-url", () => ({ publicAppUrl: () => "https://app.example" }));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/staff-alerts", () => ({
  sendStaffAlert: vi.fn(),
  staffAlertHasTargets: vi.fn(
    async (_restaurantId: string, rules: { alertPhones: string[]; alertGroupJid: string | null }) =>
      Boolean(rules.alertGroupJid) || rules.alertPhones.length > 0
  )
}));
vi.mock("@/lib/staff-attendance-data", () => ({ getLateRules: vi.fn() }));

import { processStaffFeedbackDigest } from "@/lib/staff-feedback-digest";

const cafeA = "23000000-0000-0000-0000-00000000000a";
const cafeB = "23000000-0000-0000-0000-00000000000b";

type Call = { table: string; op: string; args: unknown[]; filters: [string, unknown][] };

function fakeAdmin(pending: unknown[]) {
  const calls: Call[] = [];
  const from = vi.fn((table: string) => {
    const call: Call = { table, op: "select", args: [], filters: [] };
    calls.push(call);
    const builder: Record<string, unknown> = {};
    builder.update = (...args: unknown[]) => {
      call.op = "update";
      call.args = args;
      return builder;
    };
    builder.select = () => builder;
    for (const name of ["eq", "is", "or", "in", "limit"]) {
      builder[name] = (column: string, value: unknown) => {
        call.filters.push([`${name}:${column}`, value]);
        return builder;
      };
    }
    builder.maybeSingle = () => Promise.resolve({ data: { name: "Chai Xpress", phone_country_code: "971" }, error: null });
    builder.then = (resolve: (value: unknown) => unknown) =>
      Promise.resolve(call.table === "staff_feedback" && call.op === "select" ? { data: pending, error: null } : { error: null }).then(resolve);
    return builder;
  });
  vi.mocked(getSupabaseAdmin).mockReturnValue({ from } as never);
  return calls;
}

const updates = (calls: Call[]) => calls.filter((call) => call.op === "update");

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(sendStaffAlert).mockResolvedValue({ sent: 1, failed: 0, recorded: false });
});

describe("processStaffFeedbackDigest", () => {
  it("sends one count-only summary per restaurant and marks those messages", async () => {
    const calls = fakeAdmin([
      { id: "f1", restaurant_id: cafeA, anonymous: true, owner_only: false },
      { id: "f2", restaurant_id: cafeA, anonymous: true, owner_only: true },
      { id: "f3", restaurant_id: cafeA, anonymous: false, owner_only: true }
    ]);
    vi.mocked(getLateRules).mockResolvedValue({ ...DEFAULT_LATE_RULES, alertPhones: ["971501234567"] });

    expect(await processStaffFeedbackDigest()).toEqual({ restaurants: 1, sent: 1, skipped: 0, failed: 0 });

    expect(calls[0].filters).toEqual(
      expect.arrayContaining([
        ["is:digest_sent_at", null],
        ["or:anonymous.eq.true,owner_only.eq.true", undefined]
      ])
    );
    expect(vi.mocked(sendStaffAlert).mock.calls[0][0]).toMatchObject({
      restaurantId: cafeA,
      message:
        "📮 Chai Xpress: 3 new staff messages (2 anonymous, 2 for the owner only). Review them in Staff → Feedback: https://app.example/admin/staff/feedback"
    });
    expect(updates(calls)).toHaveLength(1);
    expect(updates(calls)[0].filters).toEqual([
      ["eq:restaurant_id", cafeA],
      ["in:id", ["f1", "f2", "f3"]]
    ]);
  });

  it("marks without sending when a restaurant has no alert numbers, and retries tomorrow when nothing was delivered", async () => {
    const calls = fakeAdmin([
      { id: "a1", restaurant_id: cafeA, anonymous: true, owner_only: false },
      { id: "b1", restaurant_id: cafeB, anonymous: true, owner_only: false }
    ]);
    vi.mocked(getLateRules).mockImplementation(async (id) =>
      id === cafeA ? { ...DEFAULT_LATE_RULES } : { ...DEFAULT_LATE_RULES, alertPhones: ["971501234567"] }
    );
    vi.mocked(sendStaffAlert).mockResolvedValue({ sent: 0, failed: 1, recorded: false });

    expect(await processStaffFeedbackDigest()).toEqual({ restaurants: 2, sent: 0, skipped: 1, failed: 1 });
    expect(updates(calls).map((call) => call.filters[0])).toEqual([["eq:restaurant_id", cafeA]]);
  });
});

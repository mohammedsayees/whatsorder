import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveStaffForDevice } from "@/lib/staff-portal-data";
import { sendStaffAlert } from "@/lib/staff-alerts";
import { getLateRules } from "@/lib/staff-attendance-data";
import { DEFAULT_LATE_RULES } from "@/lib/staff-late";
import { countSentToday, feedbackReceiptHash } from "@/lib/staff-feedback-data";

const afterTasks: Array<() => Promise<void>> = [];
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: (task: () => Promise<void>) => afterTasks.push(task) }));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ get: () => ({ value: "device-secret" }) }))
}));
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
vi.mock("@/lib/staff-feedback-data", () => ({ countSentToday: vi.fn(), feedbackReceiptHash: vi.fn() }));
vi.mock("@/lib/staff-portal-data", () => ({
  STAFF_DEVICE_COOKIE: "wo_staff_device",
  STAFF_TOKEN_PATTERN: /^[A-Za-z0-9_-]{30,64}$/,
  resolveStaffForDevice: vi.fn()
}));

import { sendFeedbackAction } from "./feedback-actions";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const staffId = "63000000-0000-4000-8000-000000000001";
const token = "A".repeat(32);

type Call = { table: string; op: string; args: unknown[] };

function fakeAdmin(results: Record<string, { data?: unknown; error?: unknown }> = {}) {
  const calls: Call[] = [];
  const from = vi.fn((table: string) => {
    const call: Call = { table, op: "select", args: [] };
    calls.push(call);
    const result = () => results[`${table}.${call.op}`] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    builder.insert = (...args: unknown[]) => {
      call.op = "insert";
      call.args = args;
      return builder;
    };
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.maybeSingle = () => Promise.resolve(result());
    builder.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve);
    return builder;
  });
  return { admin: { from }, calls };
}

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ token, category: "idea", message: "Order less milk on Fridays", ...values })) {
    data.set(key, value);
  }
  return data;
}

function setup() {
  const fake = fakeAdmin({ "restaurants.select": { data: { name: "Chai Xpress", phone_country_code: "971" } } });
  vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
  return fake;
}

const inserted = (calls: Call[]) => calls.find((call) => call.op === "insert")?.args[0] as Record<string, unknown> | undefined;

beforeEach(() => {
  vi.resetAllMocks();
  afterTasks.length = 0;
  vi.mocked(resolveStaffForDevice).mockResolvedValue({ restaurantId, staffId, fullName: "Ali Khan" });
  vi.mocked(countSentToday).mockResolvedValue(0);
  vi.mocked(feedbackReceiptHash).mockReturnValue("f".repeat(64));
  vi.mocked(getLateRules).mockResolvedValue({ ...DEFAULT_LATE_RULES, alertPhones: ["971501234567"] });
  vi.mocked(sendStaffAlert).mockResolvedValue({ sent: 1, failed: 0, recorded: false });
});

describe("sendFeedbackAction", () => {
  it("saves a named message and alerts the owner without the text", async () => {
    const { calls } = setup();

    const result = await sendFeedbackAction({}, form({}));

    expect(result.success).toBe("Sent. You can follow it below.");
    expect(inserted(calls)).toMatchObject({
      restaurant_id: restaurantId,
      staff_id: staffId,
      anonymous: false,
      receipt_hash: null,
      category: "idea",
      message: "Order less milk on Fridays",
      owner_only: false
    });
    expect(afterTasks).toHaveLength(1);
    await afterTasks[0]();
    const alert = vi.mocked(sendStaffAlert).mock.calls[0][0];
    expect(alert).toMatchObject({ restaurantId, phoneCountryCode: "971" });
    expect(alert.message).toBe(
      "💬 Chai Xpress: Ali Khan sent an idea. Review it in Staff → Feedback: https://app.example/admin/staff/feedback"
    );
    expect(alert.message).not.toContain("milk");
  });

  it("saves an anonymous message with no staff_id, a receipt for its own id, and no instant alert", async () => {
    const { calls } = setup();

    const result = await sendFeedbackAction({}, form({ category: "complaint", anonymous: "on" }));

    expect(result.success).toContain("without your name");
    const row = inserted(calls);
    expect(row).toMatchObject({ staff_id: null, anonymous: true, receipt_hash: "f".repeat(64), category: "complaint" });
    expect(feedbackReceiptHash).toHaveBeenCalledWith(staffId, row?.id);
    expect(afterTasks).toHaveLength(0);
    expect(sendStaffAlert).not.toHaveBeenCalled();
  });

  it("keeps the name on an owner-only message but sends no instant alert", async () => {
    const { calls } = setup();
    await sendFeedbackAction({}, form({ owner_only: "on" }));
    expect(inserted(calls)).toMatchObject({ staff_id: staffId, owner_only: true, anonymous: false });
    expect(afterTasks).toHaveLength(0);
  });

  it("stops at the daily limit, anonymous messages included", async () => {
    const { calls } = setup();
    vi.mocked(countSentToday).mockResolvedValue(5);
    const result = await sendFeedbackAction({}, form({ anonymous: "on" }));
    expect(result.error).toContain("up to 5 messages a day");
    expect(inserted(calls)).toBeUndefined();
    expect(vi.mocked(countSentToday).mock.calls[0]).toEqual([restaurantId, staffId, expect.stringMatching(/T00:00:00\.000Z$/)]);
  });

  it("refuses an empty message and a link not active on this phone", async () => {
    const { calls } = setup();
    expect((await sendFeedbackAction({}, form({ message: "   " }))).error).toBe("Write your message.");
    vi.mocked(resolveStaffForDevice).mockResolvedValue(null);
    expect((await sendFeedbackAction({}, form({}))).error).toContain("isn't active on this phone");
    expect(inserted(calls)).toBeUndefined();
  });

  it("sends no alert when the insert fails or no alert numbers are set", async () => {
    const failing = fakeAdmin({ "staff_feedback.insert": { error: { code: "XX000" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(failing.admin as never);
    expect((await sendFeedbackAction({}, form({}))).error).toContain("could not be sent");
    expect(afterTasks).toHaveLength(0);

    setup();
    vi.mocked(getLateRules).mockResolvedValue({ ...DEFAULT_LATE_RULES });
    await sendFeedbackAction({}, form({}));
    await Promise.all(afterTasks.map((task) => task()));
    expect(sendStaffAlert).not.toHaveBeenCalled();
  });
});

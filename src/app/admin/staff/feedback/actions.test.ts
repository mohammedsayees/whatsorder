import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { sendRiderWhatsApp } from "@/lib/rider-whatsapp";
import { findFeedbackRecipient, getFeedbackItem } from "@/lib/staff-feedback-data";
import { sendStaffPush } from "@/lib/staff-push";

const afterTasks: Array<() => Promise<void>> = [];
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: (task: () => Promise<void>) => afterTasks.push(task) }));
vi.mock("@/lib/staff-push", () => ({ sendStaffPush: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/super-admin-auth", () => ({ requireRestaurantRole: vi.fn() }));
vi.mock("@/lib/rider-whatsapp", () => ({ sendRiderWhatsApp: vi.fn() }));
vi.mock("@/lib/staff-feedback-data", () => ({ getFeedbackItem: vi.fn(), findFeedbackRecipient: vi.fn() }));

import { updateFeedbackAction } from "./actions";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const staffId = "63000000-0000-4000-8000-000000000001";
const feedbackId = "93000000-0000-4000-8000-000000000001";

type Call = { table: string; op: string; args: unknown[]; filters: [string, unknown][] };

function fakeAdmin(results: Record<string, { data?: unknown; error?: unknown }> = {}) {
  const calls: Call[] = [];
  const from = vi.fn((table: string) => {
    const call: Call = { table, op: "select", args: [], filters: [] };
    calls.push(call);
    const result = () => results[`${table}.${call.op}`] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    builder.update = (...args: unknown[]) => {
      call.op = "update";
      call.args = args;
      return builder;
    };
    builder.select = () => builder;
    builder.eq = (column: string, value: unknown) => {
      call.filters.push([column, value]);
      return builder;
    };
    builder.maybeSingle = () => Promise.resolve(result());
    builder.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve);
    return builder;
  });
  return { admin: { from }, calls };
}

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ feedback_id: feedbackId, status: "done", ...values })) data.set(key, value);
  return data;
}

const item = (overrides: Record<string, unknown> = {}) => ({
  id: feedbackId,
  staff_id: staffId,
  anonymous: false,
  category: "idea",
  message: "Order less milk",
  owner_only: false,
  status: "new",
  reply: null,
  replied_at: null,
  acted_on: false,
  created_at: "2026-12-09T08:00:00Z",
  updated_at: "2026-12-09T08:00:00Z",
  ...overrides
});

function session(role: string) {
  vi.mocked(requireRestaurantRole).mockResolvedValue({
    restaurantId,
    userId: "user-1",
    role,
    restaurant: { name: "Chai Xpress", phone_country_code: "971" }
  } as never);
}

const update = (calls: Call[]) => calls.find((call) => call.op === "update");

beforeEach(() => {
  vi.resetAllMocks();
  afterTasks.length = 0;
  vi.mocked(sendRiderWhatsApp).mockResolvedValue({ delivered: true } as never);
});

describe("updateFeedbackAction", () => {
  it("saves status, acted on and the reply, then sends the reply to a named sender", async () => {
    session("owner");
    const fake = fakeAdmin({ "staff_members.select": { data: { full_name: "Ali Khan", phone: "971501234567" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    vi.mocked(getFeedbackItem).mockResolvedValue(item() as never);

    const result = await updateFeedbackAction({}, form({ reply: "We changed the milk order. Thanks!", acted_on: "on" }));

    expect(result.success).toBe("Saved and sent to Ali Khan on WhatsApp.");
    expect(getFeedbackItem).toHaveBeenCalledWith(restaurantId, feedbackId, true);
    const saved = update(fake.calls);
    expect(saved?.args[0]).toMatchObject({
      status: "done",
      acted_on: true,
      reply: "We changed the milk order. Thanks!",
      replied_by_user_id: "user-1"
    });
    expect(saved?.filters).toEqual([
      ["id", feedbackId],
      ["restaurant_id", restaurantId]
    ]);
    expect(vi.mocked(sendRiderWhatsApp).mock.calls[0][0].message).toContain("We changed the milk order. Thanks!");
  });

  it("never sends WhatsApp for an anonymous message", async () => {
    session("owner");
    const fake = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    vi.mocked(getFeedbackItem).mockResolvedValue(item({ staff_id: null, anonymous: true }) as never);

    const result = await updateFeedbackAction({}, form({ status: "new", reply: "Thanks, we'll look at it." }));

    expect(result.success).toBe("Saved. The sender can see it on their staff page now.");
    // Received + a reply = looking into it.
    expect(update(fake.calls)?.args[0]).toMatchObject({ reply: "Thanks, we'll look at it.", status: "looking" });
    expect(fake.calls.some((call) => call.table === "staff_members")).toBe(false);
    expect(sendRiderWhatsApp).not.toHaveBeenCalled();
    // The response says nothing about who sent it.
    expect(JSON.stringify(result)).not.toContain(staffId);

    // The phone notification goes to the sender, found on the server only.
    vi.mocked(findFeedbackRecipient).mockResolvedValue(staffId);
    expect(afterTasks).toHaveLength(1);
    await afterTasks[0]();
    expect(findFeedbackRecipient).toHaveBeenCalledWith(restaurantId, feedbackId);
    const push = vi.mocked(sendStaffPush).mock.calls[0][0];
    expect(push).toMatchObject({ restaurantId, staffId, ttlSeconds: 86400 });
    expect(push.payload.body).not.toContain("look at it");
  });

  it("keeps managers away from owner-only messages", async () => {
    session("manager");
    const fake = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    vi.mocked(getFeedbackItem).mockResolvedValue(null);

    const result = await updateFeedbackAction({}, form({}));

    expect(getFeedbackItem).toHaveBeenCalledWith(restaurantId, feedbackId, false);
    expect(result.error).toBe("Message not found.");
    expect(update(fake.calls)).toBeUndefined();
  });

  it("scopes a manager's update to messages that aren't owner-only", async () => {
    session("manager");
    const fake = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    vi.mocked(getFeedbackItem).mockResolvedValue(item() as never);

    await updateFeedbackAction({}, form({ status: "looking" }));

    expect(update(fake.calls)?.filters).toContainEqual(["owner_only", false]);
    // Unchanged reply: no reply fields written, nothing sent.
    expect(update(fake.calls)?.args[0]).toEqual({ status: "looking", acted_on: false });
    expect(sendRiderWhatsApp).not.toHaveBeenCalled();
    expect(afterTasks).toHaveLength(0);
  });

  it("keeps a chosen status other than Received when replying", async () => {
    session("owner");
    const fake = fakeAdmin({ "staff_members.select": { data: { full_name: "Ali Khan", phone: "971501234567" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    vi.mocked(getFeedbackItem).mockResolvedValue(item() as never);

    await updateFeedbackAction({}, form({ status: "not_now", reply: "Not this month, sorry." }));

    expect(update(fake.calls)?.args[0]).toMatchObject({ status: "not_now" });
  });

  it("offers a manual WhatsApp link when sending fails", async () => {
    session("owner");
    const fake = fakeAdmin({ "staff_members.select": { data: { full_name: "Ali Khan", phone: "971501234567" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    vi.mocked(getFeedbackItem).mockResolvedValue(item() as never);
    vi.mocked(sendRiderWhatsApp).mockResolvedValue({ delivered: false, reason: "no_open_service_window" } as never);

    const result = await updateFeedbackAction({}, form({ reply: "Thanks" }));

    expect(result.success).toBe("Saved. They can see it on their staff page now.");
    expect(result.warning).toContain("last 24 hours");
    expect(result.manualWhatsAppUrl).toContain("whatsapp.com");
  });

  it("refuses a bad status or id", async () => {
    session("owner");
    expect((await updateFeedbackAction({}, form({ status: "deleted" }))).error).toBe("Choose a status.");
    expect((await updateFeedbackAction({}, form({ feedback_id: "nope" }))).error).toBe("Message not found.");
  });
});

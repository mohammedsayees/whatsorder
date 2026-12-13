import { beforeEach, describe, expect, it, vi } from "vitest";

const afterTasks: Array<() => unknown> = [];

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: (task: () => unknown) => afterTasks.push(task) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "device-secret" }) }) }));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/staff-portal-data", () => ({
  STAFF_DEVICE_COOKIE: "wo_staff_device",
  STAFF_TOKEN_PATTERN: /^[A-Za-z0-9_-]{30,64}$/,
  resolveStaffForDevice: vi.fn()
}));
vi.mock("@/lib/staff-team-alerts-data", () => ({ getTeamIdentityForStaff: vi.fn() }));
vi.mock("@/lib/staff-page-pin", () => ({ checkStaffPagePin: vi.fn() }));
vi.mock("@/lib/staff-feedback-reply", () => ({ saveFeedbackUpdate: vi.fn() }));
vi.mock("@/lib/staff-decisions", () => ({
  announceStaffDecision: vi.fn(),
  decideAdvanceRequest: vi.fn(),
  decideClockRequest: vi.fn(),
  decideLeaveRequest: vi.fn(),
  loadDecisionMember: vi.fn(),
  notifyStaffMember: vi.fn()
}));

import {
  announceStaffDecision,
  decideAdvanceRequest,
  decideClockRequest,
  decideLeaveRequest,
  notifyStaffMember
} from "@/lib/staff-decisions";
import { saveFeedbackUpdate } from "@/lib/staff-feedback-reply";
import { checkStaffPagePin } from "@/lib/staff-page-pin";
import { resolveStaffForDevice } from "@/lib/staff-portal-data";
import { getTeamIdentityForStaff } from "@/lib/staff-team-alerts-data";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  decideAdvanceFromStaffPageAction,
  decideClockRequestFromStaffPageAction,
  decideLeaveFromStaffPageAction,
  replyFeedbackFromStaffPageAction
} from "./team-decision-actions";

const token = "t".repeat(40);
const restaurantId = "23000000-0000-0000-0000-000000000001";
const partnerStaffId = "63000000-0000-4000-8000-000000000009";
const requestId = "83000000-0000-4000-8000-000000000001";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const admin = {
  from: () => {
    const builder: Record<string, unknown> = {};
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.maybeSingle = () => Promise.resolve({ data: { name: "Chai Xpress", phone_country_code: "971" }, error: null });
    return builder;
  }
};

beforeEach(() => {
  vi.clearAllMocks();
  afterTasks.length = 0;
  vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
  vi.mocked(resolveStaffForDevice).mockResolvedValue({ restaurantId, staffId: partnerStaffId, fullName: "Sara" });
  vi.mocked(getTeamIdentityForStaff).mockResolvedValue({ userId: "user-partner", role: "owner" });
  vi.mocked(notifyStaffMember).mockResolvedValue({});
});

describe("decideLeaveFromStaffPageAction", () => {
  it("decides as the linked login, from the staff page, and tells the person", async () => {
    vi.mocked(decideLeaveRequest).mockResolvedValue({
      success: "Approved 2 days for Ali Khan.",
      approved: true,
      days: 2,
      message: "Hi Ali, your annual leave … was approved ✅",
      member: { id: "staff-ali", full_name: "Ali Khan", phone: "971500000001", status: "active", joining_date: "2025-01-01", leaving_date: null },
      request: { staff_id: "staff-ali" }
    } as never);
    const result = await decideLeaveFromStaffPageAction({}, form({ token, request_id: requestId, decision: "approve", days: "2" }));
    expect(result).toEqual({ success: "Approved 2 days for Ali Khan." });
    expect(vi.mocked(decideLeaveRequest).mock.calls[0][0]).toMatchObject({
      restaurantId,
      userId: "user-partner",
      via: "staff_page",
      staffId: partnerStaffId,
      restaurant: { name: "Chai Xpress" }
    });
    expect(vi.mocked(decideLeaveRequest).mock.calls[0][1]).toEqual({ requestId, decision: "approve", note: null, daysRaw: "2" });
    expect(notifyStaffMember).toHaveBeenCalledWith(expect.objectContaining({ phone: "971500000001" }));
    expect(afterTasks).toHaveLength(1);
    await afterTasks[0]();
    expect(vi.mocked(announceStaffDecision).mock.calls[0][0]).toMatchObject({ kind: "leave_decided", subjectStaffId: "staff-ali" });
  });

  it("refuses a phone the link isn't locked to", async () => {
    vi.mocked(resolveStaffForDevice).mockResolvedValue(null);
    const result = await decideLeaveFromStaffPageAction({}, form({ token, request_id: requestId, decision: "approve" }));
    expect(result.error).toMatch(/isn't active on this phone/);
    expect(decideLeaveRequest).not.toHaveBeenCalled();
  });

  it("refuses staff without a linked owner/manager login", async () => {
    vi.mocked(getTeamIdentityForStaff).mockResolvedValue(null);
    const result = await decideLeaveFromStaffPageAction({}, form({ token, request_id: requestId, decision: "approve" }));
    expect(result.error).toBe("Only owners and managers can decide requests.");
    expect(decideLeaveRequest).not.toHaveBeenCalled();
  });

  it("refuses bad input before looking anything up", async () => {
    const result = await decideLeaveFromStaffPageAction({}, form({ token, request_id: "nope", decision: "approve" }));
    expect(result.error).toBeTruthy();
    expect(resolveStaffForDevice).not.toHaveBeenCalled();
  });

  it("passes decision errors through without announcing", async () => {
    vi.mocked(decideLeaveRequest).mockResolvedValue({ error: "You can't decide your own request." });
    const result = await decideLeaveFromStaffPageAction({}, form({ token, request_id: requestId, decision: "reject" }));
    expect(result).toEqual({ error: "You can't decide your own request." });
    expect(afterTasks).toHaveLength(0);
  });
});

describe("decideClockRequestFromStaffPageAction", () => {
  it("lets a manager decide clock requests", async () => {
    vi.mocked(getTeamIdentityForStaff).mockResolvedValue({ userId: "user-manager", role: "manager" });
    vi.mocked(decideClockRequest).mockResolvedValue({
      success: "Approved: clocked in.",
      approved: true,
      request: { staff_id: "staff-ali", intent: "in" }
    } as never);
    const result = await decideClockRequestFromStaffPageAction({}, form({ token, request_id: requestId, decision: "approve" }));
    expect(result).toEqual({ success: "Approved: clocked in." });
    expect(vi.mocked(decideClockRequest).mock.calls[0][0]).toMatchObject({ userId: "user-manager", via: "staff_page" });
  });
});

describe("decideAdvanceFromStaffPageAction", () => {
  const advanceForm = (extra: Record<string, string> = {}) =>
    form({ token, advance_id: requestId, decision: "approve", amount: "300", pin: "2580", ...extra });

  it("decides with the owner's PIN, as the linked login, and announces to owners", async () => {
    vi.mocked(checkStaffPagePin).mockResolvedValue({ ok: true });
    vi.mocked(decideAdvanceRequest).mockResolvedValue({
      success: "Approved AED 300.00 for Ali Khan.",
      approved: true,
      message: "Hi Ali, your salary advance … was approved ✅",
      member: { id: "staff-ali", full_name: "Ali Khan", phone: "971500000001" }
    } as never);
    const result = await decideAdvanceFromStaffPageAction({}, advanceForm({ over_limit: "on", note: "Ok" }));
    expect(result).toEqual({ success: "Approved AED 300.00 for Ali Khan." });
    expect(checkStaffPagePin).toHaveBeenCalledWith(restaurantId, partnerStaffId, "2580");
    expect(vi.mocked(decideAdvanceRequest).mock.calls[0][0]).toMatchObject({ via: "staff_page", staffId: partnerStaffId });
    expect(vi.mocked(decideAdvanceRequest).mock.calls[0][1]).toEqual({
      advanceId: requestId,
      decision: "approve",
      note: "Ok",
      amountRaw: "300",
      overLimit: true
    });
    await afterTasks[0]();
    expect(vi.mocked(announceStaffDecision).mock.calls[0][0]).toMatchObject({ kind: "advance_decided", audience: "owners" });
  });

  it("needs a PIN", async () => {
    const result = await decideAdvanceFromStaffPageAction({}, advanceForm({ pin: "" }));
    expect(result.error).toBe("Enter your PIN.");
    expect(resolveStaffForDevice).not.toHaveBeenCalled();
  });

  it("stops on a wrong PIN", async () => {
    vi.mocked(checkStaffPagePin).mockResolvedValue({ ok: false, error: "Wrong PIN. 4 tries left." });
    const result = await decideAdvanceFromStaffPageAction({}, advanceForm());
    expect(result).toEqual({ error: "Wrong PIN. 4 tries left." });
    expect(decideAdvanceRequest).not.toHaveBeenCalled();
  });

  it("refuses managers", async () => {
    vi.mocked(getTeamIdentityForStaff).mockResolvedValue({ userId: "user-manager", role: "manager" });
    const result = await decideAdvanceFromStaffPageAction({}, advanceForm());
    expect(result.error).toBe("Only owners can decide salary advances.");
    expect(checkStaffPagePin).not.toHaveBeenCalled();
    expect(decideAdvanceRequest).not.toHaveBeenCalled();
  });

  it("passes the own-request refusal through", async () => {
    vi.mocked(checkStaffPagePin).mockResolvedValue({ ok: true });
    vi.mocked(decideAdvanceRequest).mockResolvedValue({ error: "You can't decide your own request." });
    const result = await decideAdvanceFromStaffPageAction({}, advanceForm());
    expect(result).toEqual({ error: "You can't decide your own request." });
    expect(afterTasks).toHaveLength(0);
  });
});

describe("replyFeedbackFromStaffPageAction", () => {
  it("saves a manager's reply from the staff page without owner-only messages", async () => {
    vi.mocked(getTeamIdentityForStaff).mockResolvedValue({ userId: "user-manager", role: "manager" });
    vi.mocked(saveFeedbackUpdate).mockResolvedValue({ success: "Saved." });
    const result = await replyFeedbackFromStaffPageAction(
      {},
      form({ token, feedback_id: requestId, status: "looking", reply: "  On it  " })
    );
    expect(result).toEqual({ success: "Saved." });
    expect(vi.mocked(saveFeedbackUpdate).mock.calls[0][0]).toMatchObject({
      userId: "user-manager",
      via: "staff_page",
      includeOwnerOnly: false
    });
    expect(vi.mocked(saveFeedbackUpdate).mock.calls[0][1]).toEqual({ feedbackId: requestId, chosenStatus: "looking", reply: "On it" });
  });

  it("lets owners see owner-only messages", async () => {
    vi.mocked(saveFeedbackUpdate).mockResolvedValue({ success: "Saved." });
    await replyFeedbackFromStaffPageAction({}, form({ token, feedback_id: requestId, status: "done", reply: "" }));
    expect(vi.mocked(saveFeedbackUpdate).mock.calls[0][0]).toMatchObject({ includeOwnerOnly: true });
  });

  it("refuses an unknown status", async () => {
    const result = await replyFeedbackFromStaffPageAction({}, form({ token, feedback_id: requestId, status: "deleted" }));
    expect(result.error).toBe("Choose a status.");
    expect(saveFeedbackUpdate).not.toHaveBeenCalled();
  });
});

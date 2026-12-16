import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

let signatureOk = true;
const runCheck = vi.fn(async (..._args: unknown[]) => ({ alerted: 1 }));
const runReminders = vi.fn(async (..._args: unknown[]) => ({ reminded: 2 }));
const runOwnerCheck = vi.fn(async (..._args: unknown[]) => ({ alerted: 1, reminded: 1 }));
const runDeadlineCheck = vi.fn(async (..._args: unknown[]) => ({ alerted: 1 }));
const runBreakCheck = vi.fn(async (..._args: unknown[]) => ({ alerted: 1 }));
const runMissedCheck = vi.fn(async (..._args: unknown[]) => ({ alerted: 0 }));
const runAuto = vi.fn(async (..._args: unknown[]) => ({ closed: 0 }));
const staffChecksAllowed = vi.fn(async (..._args: unknown[]) => true);
let integrations: Array<{ restaurant_id: string; connector_session_id: string }> = [];
const filters: Array<[string, unknown]> = [];

vi.mock("@/lib/whatsapp-web-signing", () => ({
  CONNECTOR_SIGNATURE_HEADER: "x-sig",
  CONNECTOR_TIMESTAMP_HEADER: "x-ts",
  verifyConnectorPayload: (input: { target: string }) => signatureOk && input.target === "POST:/api/whatsapp-web/staff-check"
}));
vi.mock("@/lib/staff-no-show", () => ({ runNoShowCheck: (...args: unknown[]) => runCheck(...args) }));
vi.mock("@/lib/staff-missed-clock-out", () => ({
  runMissedClockOutCheck: (...args: unknown[]) => runMissedCheck(...args)
}));
vi.mock("@/lib/staff-auto-clock-out", () => ({ runAutoClockOut: (...args: unknown[]) => runAuto(...args) }));
vi.mock("@/lib/staff-shift-reminders", () => ({ runShiftReminders: (...args: unknown[]) => runReminders(...args) }));
vi.mock("@/lib/staff-checklist-data", () => ({
  runChecklistOwnerCheck: (...args: unknown[]) => runOwnerCheck(...args),
  runChecklistDeadlineCheck: (...args: unknown[]) => runDeadlineCheck(...args)
}));
vi.mock("@/lib/staff-breaks-data", () => ({
  runBreakOverrunCheck: (...args: unknown[]) => runBreakCheck(...args)
}));
vi.mock("@/lib/plan-gates", () => ({ staffChecksAllowed: (...args: unknown[]) => staffChecksAllowed(...args) }));
vi.mock("@/lib/supabase", () => ({
  getSupabaseAdmin: () => ({
    from: () => {
      const builder = {
        select: () => builder,
        eq: (column: string, value: unknown) => {
          filters.push([column, value]);
          return builder;
        },
        in: (column: string, value: unknown) => {
          filters.push([column, value]);
          return Promise.resolve({ data: integrations, error: null });
        }
      };
      return builder;
    }
  })
}));

import { POST } from "./route";

const A = "23000000-0000-0000-0000-00000000000a";
const B = "23000000-0000-0000-0000-00000000000b";

function request(body: unknown) {
  return new NextRequest("https://app.test/api/whatsapp-web/staff-check", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "x-sig": "sig", "x-ts": "1" }
  });
}

describe("POST /api/whatsapp-web/staff-check", () => {
  beforeEach(() => {
    signatureOk = true;
    runCheck.mockClear();
    runAuto.mockClear();
    runReminders.mockClear();
    runBreakCheck.mockClear();
    runOwnerCheck.mockClear();
    runDeadlineCheck.mockClear();
    staffChecksAllowed.mockClear();
    staffChecksAllowed.mockResolvedValue(true);
    filters.length = 0;
    integrations = [{ restaurant_id: A, connector_session_id: "sess-a" }];
  });

  it("rejects unsigned calls", async () => {
    signatureOk = false;
    const response = await POST(request({ sessions: [{ sessionId: "sess-a", restaurantId: A }] }));
    expect(response.status).toBe(401);
    expect(runCheck).not.toHaveBeenCalled();
  });

  it("checks only restaurants whose active WhatsApp Web session matches", async () => {
    const response = await POST(
      request({
        sessions: [
          { sessionId: "sess-a", restaurantId: A },
          { sessionId: "forged", restaurantId: B },
          { sessionId: 7, restaurantId: B }
        ]
      })
    );
    expect(await response.json()).toEqual({ ok: true, checked: 1, alerted: 1, reminded: 2, checklistAlerts: 3, breakAlerts: 1 });
    expect(runCheck).toHaveBeenCalledTimes(1);
    expect(runCheck.mock.calls[0][0]).toBe(A);
    expect(runMissedCheck).toHaveBeenCalledTimes(1);
    expect(runMissedCheck.mock.calls[0][0]).toBe(A);
    expect(runAuto).toHaveBeenCalledTimes(1);
    expect(runAuto.mock.calls[0][0]).toBe(A);
    expect(runReminders).toHaveBeenCalledTimes(1);
    expect(runReminders.mock.calls[0][0]).toBe(A);
    expect(runOwnerCheck).toHaveBeenCalledTimes(1);
    expect(runOwnerCheck.mock.calls[0][0]).toBe(A);
    expect(runDeadlineCheck).toHaveBeenCalledTimes(1);
    expect(runDeadlineCheck.mock.calls[0]).toEqual([A, expect.any(String)]);
    expect(runBreakCheck).toHaveBeenCalledTimes(1);
    expect(runBreakCheck.mock.calls[0][0]).toBe(A);
    expect(filters).toEqual(
      expect.arrayContaining([
        ["provider", "whatsapp_web"],
        ["status", "active"]
      ])
    );
  });

  it("skips restaurants whose plan has no staff tools and survives a failing check", async () => {
    integrations = [
      { restaurant_id: A, connector_session_id: "sess-a" },
      { restaurant_id: B, connector_session_id: "sess-b" }
    ];
    staffChecksAllowed.mockImplementation(async (id) => id !== A);
    runCheck.mockRejectedValueOnce(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await POST(
      request({ sessions: [{ sessionId: "sess-a", restaurantId: A }, { sessionId: "sess-b", restaurantId: B }] })
    );
    expect(await response.json()).toEqual({ ok: true, checked: 0, alerted: 0, reminded: 2, checklistAlerts: 3, breakAlerts: 1 });
    expect(runCheck).toHaveBeenCalledTimes(1);
    expect(runCheck.mock.calls[0][0]).toBe(B);
    // A failing no-show check doesn't stop that restaurant's shift reminders.
    expect(runReminders).toHaveBeenCalledTimes(1);
    expect(runReminders.mock.calls[0][0]).toBe(B);
    // ...nor its checklist owner check.
    expect(runOwnerCheck).toHaveBeenCalledTimes(1);
    expect(runOwnerCheck.mock.calls[0][0]).toBe(B);
    // ...nor its start-of-shift deadline check.
    expect(runDeadlineCheck).toHaveBeenCalledTimes(1);
    expect(runDeadlineCheck.mock.calls[0][0]).toBe(B);
    // ...nor its break over-time check.
    expect(runBreakCheck).toHaveBeenCalledTimes(1);
    expect(runBreakCheck.mock.calls[0][0]).toBe(B);
  });
});

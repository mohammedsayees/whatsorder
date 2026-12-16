import { expect, it, vi } from "vitest";
import { runStaffSummaries } from "@/lib/staff-summary";

const send = vi.fn().mockResolvedValue("web:1");
const insert = vi.fn().mockResolvedValue({ error: null });
const match = vi.fn().mockResolvedValue({ error: null });
const rpc = vi.fn().mockResolvedValue({ data: [{ restaurant_id: "cafe", group_jid: "ops@g.us" }] });
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: () => ({
  rpc, from: () => ({ insert, update: () => ({ match }) })
}) }));
vi.mock("@/lib/staff-attendance-data", () => ({ getAttendanceSessions: async () => [
  { staff_id: "private-id", clock_in_at: "2026-01-01T04:00:00Z", clock_out_at: "2026-01-01T12:00:00Z" }
] }));
vi.mock("@/lib/staff-roster-data", () => ({ getRosterEntries: async () => [] }));
vi.mock("@/lib/staff-leave-data", () => ({ getApprovedLeave: async () => [] }));
vi.mock("@/lib/whatsapp-integration", () => ({ sendRestaurantWhatsAppText: (...args: unknown[]) => send(...args) }));

it("sends yesterday’s aggregate once per eligible UAE workspace", async () => {
  const now = new Date("2026-01-01T21:00:00Z");
  await runStaffSummaries(now);
  expect(rpc).toHaveBeenCalledWith("pending_staff_summaries", { target_date: "2026-01-01" });
  expect(insert).toHaveBeenCalledWith({ restaurant_id: "cafe", work_date: "2026-01-01" });
  expect(send).toHaveBeenCalledWith("cafe", "ops@g.us",
    "Staff attendance · 2026-01-01\nScheduled 0 · Attended 1\nLate 0 · Absent 0 · On leave 0");
  expect(match).toHaveBeenCalledOnce();
  insert.mockResolvedValueOnce({ error: { code: "23505" } });
  await runStaffSummaries(now);
  rpc.mockResolvedValueOnce({ data: [] });
  await runStaffSummaries(now);
  expect(send).toHaveBeenCalledOnce();
});

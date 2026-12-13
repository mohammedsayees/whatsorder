import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/rider-whatsapp", () => ({ sendRiderWhatsApp: vi.fn() }));
vi.mock("@/lib/whatsapp-integration", () => ({ sendRestaurantWhatsAppText: vi.fn() }));
vi.mock("@/lib/staff-team-alerts-data", () => ({
  recordStaffAlert: vi.fn(),
  finishStaffAlert: vi.fn(),
  getTeamAlertReceivers: vi.fn(),
  hasTeamAlertReceivers: vi.fn(),
  pushTeamAlert: vi.fn()
}));

import { sendRiderWhatsApp } from "@/lib/rider-whatsapp";
import { sendStaffAlert, staffAlertHasTargets } from "@/lib/staff-alerts";
import {
  finishStaffAlert,
  getTeamAlertReceivers,
  hasTeamAlertReceivers,
  pushTeamAlert,
  recordStaffAlert
} from "@/lib/staff-team-alerts-data";
import { getSupabaseAdmin } from "@/lib/supabase";
import { sendRestaurantWhatsAppText } from "@/lib/whatsapp-integration";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const subjectStaffId = "63000000-0000-4000-8000-000000000001";
const admin = { from: vi.fn() };
const receivers = [{ staffId: "63000000-0000-4000-8000-000000000009", userId: "user-9", role: "owner" }];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
  vi.mocked(sendRestaurantWhatsAppText).mockResolvedValue("wamid-1" as never);
  vi.mocked(sendRiderWhatsApp).mockResolvedValue({ delivered: true } as never);
  vi.mocked(recordStaffAlert).mockResolvedValue({ id: "alert-1", isNew: true });
  vi.mocked(getTeamAlertReceivers).mockResolvedValue(receivers);
  vi.mocked(pushTeamAlert).mockResolvedValue(1);
});

const team = { kind: "late" as const, title: "⏰ Ali is 25 min late", subjectStaffId, restaurantName: "Chai Xpress" };

describe("sendStaffAlert", () => {
  it("without team: sends WhatsApp only, as before", async () => {
    const result = await sendStaffAlert({
      restaurantId,
      rules: { alertPhones: ["971500000001"], alertGroupJid: "123456@g.us" },
      message: "hello"
    });
    expect(result).toEqual({ sent: 2, failed: 0, recorded: false });
    expect(recordStaffAlert).not.toHaveBeenCalled();
    expect(pushTeamAlert).not.toHaveBeenCalled();
  });

  it("saves the alert, pushes to receivers and records what WhatsApp did", async () => {
    vi.mocked(sendRiderWhatsApp).mockResolvedValue({ delivered: false } as never);
    const result = await sendStaffAlert({
      restaurantId,
      rules: { alertPhones: ["971500000001"], alertGroupJid: null },
      message: "⏰ Chai Xpress: Ali clocked in 25 min late",
      team
    });
    expect(result).toEqual({ sent: 0, failed: 1, recorded: true });
    expect(recordStaffAlert).toHaveBeenCalledWith(admin, {
      restaurantId,
      kind: "late",
      audience: "managers",
      subjectStaffId,
      title: team.title,
      body: "⏰ Chai Xpress: Ali clocked in 25 min late",
      dedupeKey: undefined,
      whatsappStatus: "pending"
    });
    expect(pushTeamAlert).toHaveBeenCalledWith(admin, {
      restaurantId,
      restaurantName: "Chai Xpress",
      alertId: "alert-1",
      kind: "late",
      audience: "managers",
      subjectStaffId,
      title: team.title,
      receivers
    });
    expect(finishStaffAlert).toHaveBeenCalledWith(admin, {
      restaurantId,
      alertId: "alert-1",
      whatsappStatus: "failed",
      pushCount: 1
    });
  });

  it("still saves and pushes when no WhatsApp alert is set up", async () => {
    const result = await sendStaffAlert({
      restaurantId,
      rules: { alertPhones: [], alertGroupJid: null },
      message: "msg",
      team: { ...team, audience: "owners", kind: "advance_request" }
    });
    expect(result).toEqual({ sent: 0, failed: 0, recorded: true });
    expect(vi.mocked(recordStaffAlert).mock.calls[0][1]).toMatchObject({
      audience: "owners",
      whatsappStatus: "not_configured"
    });
    expect(pushTeamAlert).toHaveBeenCalledTimes(1);
    expect(sendRiderWhatsApp).not.toHaveBeenCalled();
  });

  it("a retried alert (same dedupe key) is not pushed again, only its WhatsApp result updated", async () => {
    vi.mocked(recordStaffAlert).mockResolvedValue({ id: "alert-1", isNew: false });
    await sendStaffAlert({
      restaurantId,
      rules: { alertPhones: [], alertGroupJid: "123456@g.us" },
      message: "msg",
      team: { ...team, kind: "no_show", dedupeKey: "no_show:2026-12-13:a" }
    });
    expect(pushTeamAlert).not.toHaveBeenCalled();
    expect(finishStaffAlert).toHaveBeenCalledWith(admin, {
      restaurantId,
      alertId: "alert-1",
      whatsappStatus: "sent",
      pushCount: undefined
    });
  });

  it("onlyOnce: sends nothing when the key was already used or the alert couldn't be saved", async () => {
    const rules = { alertPhones: [], alertGroupJid: "123456@g.us" };
    const onceTeam = { ...team, dedupeKey: "missed_clock_out:s1", onlyOnce: true };
    vi.mocked(recordStaffAlert).mockResolvedValueOnce({ id: "alert-1", isNew: false });
    expect(await sendStaffAlert({ restaurantId, rules, message: "m", team: onceTeam })).toEqual({
      sent: 0,
      failed: 0,
      recorded: false
    });
    vi.mocked(recordStaffAlert).mockResolvedValueOnce(null);
    await sendStaffAlert({ restaurantId, rules, message: "m", team: onceTeam });
    expect(sendRestaurantWhatsAppText).not.toHaveBeenCalled();
    expect(pushTeamAlert).not.toHaveBeenCalled();

    const result = await sendStaffAlert({ restaurantId, rules, message: "m", team: onceTeam });
    expect(result).toMatchObject({ sent: 1, recorded: true });
  });

  it("never throws when saving fails, and still sends WhatsApp", async () => {
    vi.mocked(recordStaffAlert).mockRejectedValue(new Error("db down"));
    const result = await sendStaffAlert({
      restaurantId,
      rules: { alertPhones: [], alertGroupJid: "123456@g.us" },
      message: "msg",
      team
    });
    expect(result).toEqual({ sent: 1, failed: 0, recorded: false });
    expect(pushTeamAlert).not.toHaveBeenCalled();
  });
});

describe("staffAlertHasTargets", () => {
  it("is true with WhatsApp targets without asking for receivers", async () => {
    expect(await staffAlertHasTargets(restaurantId, { alertPhones: [], alertGroupJid: "123456@g.us" })).toBe(true);
    expect(hasTeamAlertReceivers).not.toHaveBeenCalled();
  });

  it("falls back to linked owners/managers for the audience", async () => {
    vi.mocked(hasTeamAlertReceivers).mockResolvedValue(true);
    expect(await staffAlertHasTargets(restaurantId, { alertPhones: [], alertGroupJid: null }, "owners")).toBe(true);
    expect(hasTeamAlertReceivers).toHaveBeenCalledWith(restaurantId, "owners");
    vi.mocked(hasTeamAlertReceivers).mockResolvedValue(false);
    expect(await staffAlertHasTargets(restaurantId, { alertPhones: [], alertGroupJid: null })).toBe(false);
  });
});

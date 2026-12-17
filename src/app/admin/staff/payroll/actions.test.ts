import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { sendRiderWhatsApp } from "@/lib/rider-whatsapp";
import { getAdvances, getRepayments } from "@/lib/staff-advances-data";
import {
  buildPayrollCandidates,
  getPayrollRunById,
  getPayslip,
  getPayslipsForRun
} from "@/lib/staff-payroll-data";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/super-admin-auth", () => ({ requireRestaurantRole: vi.fn() }));
vi.mock("@/lib/rider-whatsapp", () => ({ sendRiderWhatsApp: vi.fn() }));
vi.mock("@/lib/staff-advances-data", () => ({ getAdvances: vi.fn(), getRepayments: vi.fn() }));
vi.mock("@/lib/staff-payroll-data", () => ({
  buildPayrollCandidates: vi.fn(),
  getPayrollRunById: vi.fn(),
  getPayslip: vi.fn(),
  getPayslipsForRun: vi.fn()
}));

import {
  addPayslipLineAction,
  finalizePayrollAction,
  markPayrollPaidAction,
  preparePayrollAction,
  recalculatePayrollAction,
  reopenPayrollAction
} from "./actions";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const staffId = "63000000-0000-4000-8000-000000000001";
const runId = "a3000000-0000-4000-8000-000000000001";
const payslipId = "b3000000-0000-4000-8000-000000000001";

type Call = { table: string; op: string; args: unknown[]; filters: [string, unknown][] };

function fakeAdmin(results: Record<string, { data?: unknown; error?: unknown }> = {}) {
  const calls: Call[] = [];
  const from = vi.fn((table: string) => {
    const call: Call = { table, op: "select", args: [], filters: [] };
    calls.push(call);
    const result = () => results[`${table}.${call.op}`] ??
      (table === "staff_members" ? { data: [{ id: staffId, on_payroll: true }] } : { data: null, error: null });
    const builder: Record<string, unknown> = {};
    for (const op of ["insert", "update", "upsert", "delete"]) {
      builder[op] = (...args: unknown[]) => {
        call.op = op;
        call.args = args;
        return builder;
      };
    }
    builder.select = () => builder;
    for (const filter of ["eq", "in"]) {
      builder[filter] = (column: string, value: unknown) => {
        call.filters.push([column, value]);
        return builder;
      };
    }
    builder.single = () => Promise.resolve(result());
    builder.maybeSingle = () => Promise.resolve(result());
    builder.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve);
    return builder;
  });
  return { admin: { from }, calls };
}

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const candidate = {
  member: { id: staffId, full_name: "Ali Khan", job_title: "Barista", joining_date: "2025-01-01", leaving_date: null, status: "active" },
  compensation: {
    staff_id: staffId,
    pay_basis: "monthly",
    basic_amount: 2000,
    housing_allowance: 0,
    transport_allowance: 0,
    other_allowance: 0,
    bank_name: "ENBD",
    iban: "AE070331234567890123456"
  },
  calculation: {
    lines: [{ id: "basic", label: "Basic salary", amount_fils: 200000, type: "earning", source: "auto" }],
    details: { openSessions: 0 },
    grossFils: 200000,
    deductionsFils: 0,
    netFils: 200000
  }
};

const draftRun = { id: runId, period_month: "2026-11-01", status: "draft", currency_code: "AED", finalized_at: null, paid_on: null, created_at: "" };
const payslip = {
  id: payslipId,
  run_id: runId,
  staff_id: staffId,
  staff_name: "Ali Khan",
  job_title: null,
  pay_basis: "monthly",
  lines: candidate.calculation.lines,
  details: {},
  gross_fils: 200000,
  deductions_fils: 0,
  net_fils: 200000,
  bank_name: null,
  iban_last4: null
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-06T08:00:00Z"));
  vi.mocked(requireRestaurantRole).mockResolvedValue({
    restaurantId,
    userId: "user-1",
    role: "owner",
    restaurant: { id: restaurantId, name: "Chai Xpress", country_code: "AE", time_zone: "Asia/Dubai", currency_code: "AED", phone_country_code: "971" }
  } as never);
});

afterEach(() => vi.useRealTimers());

describe("payroll is owner-only", () => {
  it("requires the owner roles", async () => {
    vi.mocked(getSupabaseAdmin).mockReturnValue(fakeAdmin().admin as never);
    vi.mocked(buildPayrollCandidates).mockResolvedValue({ candidates: [], missingSalary: [] } as never);
    await preparePayrollAction({}, form({ month: "2026-11" }));
    expect(requireRestaurantRole).toHaveBeenCalledWith(["restaurant_admin", "owner"], { area: "staff" });
  });
});

describe("preparePayrollAction", () => {
  it("creates a draft run and a payslip snapshot with only the IBAN's last 4", async () => {
    const { admin, calls } = fakeAdmin({ "staff_payroll_runs.insert": { data: { id: runId } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(buildPayrollCandidates).mockResolvedValue({ candidates: [candidate], missingSalary: [] } as never);

    const result = await preparePayrollAction({}, form({ month: "2026-11" }));

    expect(result.success).toContain("1 payslip");
    expect(calls[0].args[0]).toMatchObject({ restaurant_id: restaurantId, period_month: "2026-11-01", status: "draft", currency_code: "AED" });
    const slips = calls.find((call) => call.table === "staff_payslips")?.args[0] as Array<Record<string, unknown>>;
    expect(slips[0]).toMatchObject({ restaurant_id: restaurantId, run_id: runId, staff_id: staffId, net_fils: 200000, iban_last4: "3456" });
    expect(JSON.stringify(slips)).not.toContain("AE0703");
  });

  it("refuses future months and duplicate months", async () => {
    const { admin } = fakeAdmin({ "staff_payroll_runs.insert": { error: { code: "23505" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(buildPayrollCandidates).mockResolvedValue({ candidates: [candidate], missingSalary: [] } as never);
    expect((await preparePayrollAction({}, form({ month: "2027-01" }))).error).toContain("future");
    expect((await preparePayrollAction({}, form({ month: "2026-11" }))).error).toContain("already exists");
  });
});

describe("draft-only changes", () => {
  it("adds manual lines to a draft payslip and refuses negative pay", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getPayslip).mockResolvedValue(payslip as never);
    vi.mocked(getPayrollRunById).mockResolvedValue(draftRun as never);

    const added = await addPayslipLineAction({}, form({ payslip_id: payslipId, type: "deduction", label: "Advance", amount: "500" }));
    expect(added.success).toBe("Deduction saved.");
    expect(calls[0].args[0]).toMatchObject({ gross_fils: 200000, deductions_fils: 50000, net_fils: 150000 });

    const tooMuch = await addPayslipLineAction({}, form({ payslip_id: payslipId, type: "deduction", label: "Fine", amount: "2500" }));
    expect(tooMuch.error).toContain("more than the pay");
  });

  it("refuses edits once the payroll is finalised", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getPayslip).mockResolvedValue(payslip as never);
    vi.mocked(getPayrollRunById).mockResolvedValue({ ...draftRun, status: "finalized" } as never);

    const result = await addPayslipLineAction({}, form({ payslip_id: payslipId, type: "earning", label: "Bonus", amount: "100" }));
    expect(result.error).toContain("draft");
    expect(calls).toHaveLength(0);
  });

  it("recalculates keeping manual lines", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getPayrollRunById).mockResolvedValue(draftRun as never);
    const manual = { id: "m1", label: "Overtime", amount_fils: 1000, type: "earning", source: "manual" };
    vi.mocked(getPayslipsForRun).mockResolvedValue([{ ...payslip, lines: [...payslip.lines, manual] }] as never);
    vi.mocked(buildPayrollCandidates).mockResolvedValue({ candidates: [candidate], missingSalary: [] } as never);

    await recalculatePayrollAction({}, form({ run_id: runId }));

    const keep = vi.mocked(buildPayrollCandidates).mock.calls[0][3]!;
    expect(keep(staffId)).toEqual([manual]);
    expect(calls.find((call) => call.op === "upsert")?.args[1]).toEqual({ onConflict: "run_id,staff_id" });
  });
});

describe("finalise and pay", () => {
  it("blocks outdated drafts before writing repayments or sending payslips", async () => {
    const { admin, calls } = fakeAdmin({ "staff_members.select": { data: [{ id: staffId, on_payroll: false }] } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getPayrollRunById).mockResolvedValue(draftRun as never);
    vi.mocked(getPayslipsForRun).mockResolvedValue([payslip] as never);
    expect((await finalizePayrollAction({}, form({ run_id: runId, notify: "on" }))).error).toContain("Recalculate");
    expect(calls.every(call => call.op === "select")).toBe(true);
    expect(sendRiderWhatsApp).not.toHaveBeenCalled();
  });

  it("finalises a draft and tells staff, with manual links when WhatsApp fails", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_payroll_runs.update": { data: [{ id: runId }] },
      "staff_members.select": { data: [{ id: staffId, phone: "+971501234567", on_payroll: true }] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getPayrollRunById).mockResolvedValue(draftRun as never);
    vi.mocked(getPayslipsForRun).mockResolvedValue([payslip] as never);
    vi.mocked(sendRiderWhatsApp).mockResolvedValue({ delivered: false, reason: "no_open_service_window" } as never);

    const result = await finalizePayrollAction({}, form({ run_id: runId, notify: "on" }));

    expect(result.success).toContain("0 of 1");
    expect(result.manual?.[0].name).toBe("Ali Khan");
    const update = calls.find((call) => call.op === "update");
    expect(update?.args[0]).toMatchObject({ status: "finalized", finalized_by_user_id: "user-1" });
    expect(update?.filters).toEqual(expect.arrayContaining([["status", "draft"], ["restaurant_id", restaurantId]]));
    expect(vi.mocked(sendRiderWhatsApp).mock.calls[0][0].message).not.toContain("2,000");
  });

  it("marks only finalised payroll as paid, not in the future", async () => {
    const { admin, calls } = fakeAdmin({ "staff_payroll_runs.update": { data: [] } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect((await markPayrollPaidAction({}, form({ run_id: runId, paid_on: "2026-12-07" }))).error).toContain("future");
    expect((await markPayrollPaidAction({}, form({ run_id: runId, paid_on: "2026-12-05" }))).error).toContain("Finalise");
    expect(calls[0].filters).toEqual(expect.arrayContaining([["status", "finalized"]]));
  });
});

describe("salary advance repayments", () => {
  const advanceSlip = {
    ...payslip,
    lines: [
      ...payslip.lines,
      { id: "advance", label: "Salary advance repayment", amount_fils: 50000, type: "deduction", source: "auto" }
    ]
  };
  const given = [
    { id: "x", staff_id: staffId, status: "paid", amount_fils: 50000, paid_on: "2026-11-20", requested_fils: 50000 }
  ];

  it("records the deduction as a repayment when the payroll is finalised", async () => {
    const { admin, calls } = fakeAdmin({ "staff_payroll_runs.update": { data: [{ id: runId }] } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getPayrollRunById).mockResolvedValue(draftRun as never);
    vi.mocked(getPayslipsForRun).mockResolvedValue([advanceSlip] as never);
    vi.mocked(getAdvances).mockResolvedValue(given as never);
    vi.mocked(getRepayments).mockResolvedValue([]);

    expect((await finalizePayrollAction({}, form({ run_id: runId }))).success).toContain("finalised");
    const insert = calls.find((call) => call.table === "staff_advance_repayments" && call.op === "insert");
    expect(insert?.args[0]).toEqual([
      { restaurant_id: restaurantId, staff_id: staffId, amount_fils: 50000, source: "payroll", run_id: runId, recorded_by_user_id: "user-1" }
    ]);
  });

  it("refuses to finalise when the balance changed since the draft was calculated", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getPayrollRunById).mockResolvedValue(draftRun as never);
    vi.mocked(getPayslipsForRun).mockResolvedValue([advanceSlip] as never);
    vi.mocked(getAdvances).mockResolvedValue(given as never);
    vi.mocked(getRepayments).mockResolvedValue([{ staff_id: staffId, amount_fils: 20000 }] as never);

    expect((await finalizePayrollAction({}, form({ run_id: runId }))).error).toContain("Recalculate");
    expect(calls.some((call) => call.op === "insert" || call.op === "update")).toBe(false);
  });

  it("undoes the repayments if finalising fails, and when the payroll is reopened", async () => {
    const failing = fakeAdmin({ "staff_payroll_runs.update": { data: [] } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(failing.admin as never);
    vi.mocked(getPayrollRunById).mockResolvedValue(draftRun as never);
    vi.mocked(getPayslipsForRun).mockResolvedValue([advanceSlip] as never);
    vi.mocked(getAdvances).mockResolvedValue(given as never);
    vi.mocked(getRepayments).mockResolvedValue([]);
    expect((await finalizePayrollAction({}, form({ run_id: runId }))).error).toBeTruthy();
    expect(failing.calls.find((call) => call.table === "staff_advance_repayments" && call.op === "delete")?.filters).toEqual(
      expect.arrayContaining([["run_id", runId], ["source", "payroll"], ["restaurant_id", restaurantId]])
    );

    const reopening = fakeAdmin({ "staff_payroll_runs.update": { data: [{ id: runId }] } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(reopening.admin as never);
    await reopenPayrollAction(form({ run_id: runId }));
    expect(reopening.calls.find((call) => call.table === "staff_advance_repayments" && call.op === "delete")?.filters).toEqual(
      expect.arrayContaining([["run_id", runId], ["source", "payroll"]])
    );
  });
});


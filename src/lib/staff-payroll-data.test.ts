import { expect, it, vi } from "vitest";
import { parsePayrollMonth } from "@/lib/staff-payroll";
import { buildPayrollCandidates } from "@/lib/staff-payroll-data";

vi.mock("@/lib/staff-attendance-data", () => ({
  getLateRules: async () => ({ deductionEnabled: false })
}));

vi.mock("@/lib/supabase", () => ({
  getSupabaseAdmin: () => ({
    from(table: string) {
      const rows: Record<string, unknown[]> = {
        staff_members: ["employee", "owner", "partner", "trainee"].map(id => ({
          id, full_name: id, status: "active", joining_date: "2026-01-01", leaving_date: null,
          on_payroll: id === "employee" || id === "trainee"
        })),
        staff_compensation: ["employee", "owner"].map(staff_id => ({
          staff_id, pay_basis: "monthly", basic_amount: 1000,
          housing_allowance: 0, transport_allowance: 0, other_allowance: 0
        }))
      };
      const chain = {
        select: () => chain, eq: () => chain, gte: () => chain, lte: () => chain,
        limit: async () => ({ data: rows[table] ?? [] })
      };
      return chain;
    }
  })
}));

it("excludes people off payroll from both payslips and salary warnings, even with a saved salary", async () => {
  const result = await buildPayrollCandidates("restaurant", parsePayrollMonth("2026-12")!, "+04:00");
  expect(result.candidates.map(item => item.member.id)).toEqual(["employee"]);
  expect(result.missingSalary.map(member => member.id)).toEqual(["trainee"]);
  expect(result.notOnPayroll.map(member => member.id)).toEqual(["owner", "partner"]);
});

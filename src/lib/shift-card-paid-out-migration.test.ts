import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261217090000_shift_card_paid_outs.sql"),
  "utf8"
).toLowerCase();

describe("shift card paid-out migration", () => {
  it("keeps card paid-outs out of the till and reconciliation math", () => {
    expect(sql).not.toContain("calculate_restaurant_shift_summary(");
    expect(sql).not.toContain("refresh_closed_shift_report");
    expect(sql).not.toMatch(/alter\s+table\s+public\.(shift_cash_paid_outs|restaurant_shifts)/);
  });

  it("is tenant-scoped, read-only to members and written only by service-role RPCs", () => {
    expect(sql).toContain("references public.restaurant_shifts(id, restaurant_id)");
    expect(sql).toContain("alter table public.shift_card_paid_outs enable row level security");
    expect(sql).toContain("grant select on table public.shift_card_paid_outs to authenticated");
    expect(sql).not.toMatch(/on public\.shift_card_paid_outs\s+for\s+(insert|update|delete|all)/);
    for (const fn of ["add_shift_card_paid_out", "void_shift_card_paid_out"]) {
      expect(sql).toMatch(new RegExp(`revoke all on function public\\.${fn}\\([^)]*\\)\\s+from public, anon, authenticated`));
      expect(sql).toMatch(new RegExp(`grant execute on function public\\.${fn}\\([^)]*\\)\\s+to service_role`));
    }
  });

  it("keeps voided rows for audit and itemizes the list in report versions", () => {
    expect(sql).toContain("shift_card_paid_outs_void_check");
    expect(sql).not.toMatch(/delete\s+from\s+public\.shift_card_paid_outs/);
    expect(sql).toContain("card paid-outs can be voided only while the shift is open");
    expect(sql).toContain("'card_paid_outs'");
  });
});

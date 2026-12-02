import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (name: string) => readFileSync(resolve(process.cwd(), "supabase/migrations", name), "utf8");
const sql = read("20261218090000_finance_card_paid_out_links.sql").toLowerCase();

function fn(name: string) {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  expect(start, name).toBeGreaterThanOrEqual(0);
  return sql.slice(start, sql.indexOf("$;", start));
}

describe("finance card paid-out links migration", () => {
  it("leaves the cash linking RPCs and shift math alone", () => {
    for (const name of [
      "link_finance_paid_out_to_expense", "convert_finance_paid_out_to_expense",
      "dismiss_finance_paid_out", "unlink_finance_paid_out", "get_finance_unbilled_paid_outs",
      "finance_paid_out_context", "calculate_restaurant_shift_summary", "void_shift_cash_paid_out"
    ]) {
      expect(sql).not.toContain(`function public.${name}(`);
    }
  });

  it("links point at exactly one paid-out with a tenant-consistent key", () => {
    expect(sql).toContain("references public.shift_card_paid_outs(id, restaurant_id)");
    expect(sql).toMatch(/paid_out_kind = 'cash' and paid_out_id is not null and card_paid_out_id is null/);
    expect(sql).toMatch(/paid_out_kind = 'card' and card_paid_out_id is not null and paid_out_id is null/);
    expect(sql).toContain("on public.finance_paid_out_links(card_paid_out_id)\n  where removed_at is null");
  });

  it("marks expenses paid by card and blocks double linking", () => {
    for (const name of ["link_finance_card_paid_out_to_expense", "convert_finance_card_paid_out_to_expense"]) {
      expect(fn(name)).toContain("'card'");
      expect(fn(name)).not.toContain("'cash'");
    }
    // An expense already linked to any paid-out (cash or card) can't be linked again.
    expect(fn("link_finance_card_paid_out_to_expense"))
      .toContain("where expense_id = target_expense_id and removed_at is null");
    expect(fn("finance_card_paid_out_context")).toContain("paid_out.voided_at is null");
  });

  it("releases the link when the card paid-out is voided", () => {
    expect(fn("void_shift_card_paid_out")).toContain("update public.finance_paid_out_links set");
  });

  it("keeps the RPCs service-role only and adds no write policy", () => {
    expect(sql).toMatch(/revoke all on function public\.finance_card_paid_out_context[\s\S]*?from public, anon, authenticated;/);
    expect(sql).toMatch(/grant execute on function public\.finance_card_paid_out_context[\s\S]*?to service_role;/);
    expect(sql).not.toContain("create policy");
  });
});

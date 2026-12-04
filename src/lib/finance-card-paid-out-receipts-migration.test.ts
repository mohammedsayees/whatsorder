import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const sql = read("supabase/migrations/20261219090000_finance_card_paid_out_receipts.sql").toLowerCase();
const documentActions = read("src/app/admin/finance/documents/actions.ts");

function fn(name: string) {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  expect(start, name).toBeGreaterThanOrEqual(0);
  return sql.slice(start, sql.indexOf("$;", start));
}

describe("finance card paid-out receipts migration", () => {
  it("does not change the cash receipt RPCs", () => {
    for (const name of [
      "create_paid_out_receipt_job", "approve_finance_paid_out_receipt(",
      "approve_finance_paid_out_receipt_v2", "approve_finance_document("
    ]) {
      expect(sql).not.toContain(`function public.${name}`);
    }
  });

  it("ties a receipt to at most one paid-out, tenant-consistently, once", () => {
    expect(sql).toContain("references public.shift_card_paid_outs(id, restaurant_id)");
    expect(sql).toContain("shift_paid_out_id is null or shift_card_paid_out_id is null");
    expect(sql).toContain("on public.finance_documents(shift_card_paid_out_id)");
  });

  it("only lets the shift opener or management attach, on an open shift", () => {
    const attach = fn("create_card_paid_out_receipt_job");
    expect(attach).toContain("receipts can be attached only while the shift is open");
    expect(attach).toContain("only the shift opener or restaurant management can attach a receipt");
    expect(attach).toContain("paid_out_row.voided_at is not null");
  });

  it("posts the receipt as a card expense linked to its card paid-out", () => {
    const approve = fn("approve_finance_card_paid_out_receipt");
    expect(approve).toContain("'paid', 'card'");
    expect(approve).not.toContain("'cash'");
    expect(approve).toContain("public.link_finance_card_paid_out_to_expense(");
    expect(documentActions).toContain('"approve_finance_card_paid_out_receipt"');
  });

  it("keeps both RPCs service-role only", () => {
    expect(sql).toMatch(/revoke all on function\s+public\.create_card_paid_out_receipt_job[\s\S]*?from public, anon, authenticated;/);
    expect(sql).toMatch(/grant execute on function\s+public\.create_card_paid_out_receipt_job[\s\S]*?to service_role;/);
  });
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const data = read("src/lib/business-day-data.ts");
const page = read("src/app/admin/business-days/[id]/report/page.tsx");
const document = read("src/components/admin/BusinessDayReportDocument.tsx");

describe("business day card paid-outs", () => {
  it("reads only this tenant's non-voided card paid-outs for the day's shifts", () => {
    const body = data.slice(data.indexOf("export async function getCardPaidOutsForShifts"));
    expect(body).toContain('.from("shift_card_paid_outs")');
    expect(body).toContain('.eq("restaurant_id", session.restaurantId)');
    expect(body).toContain('.in("shift_id", shiftIds)');
    expect(body).toContain('.is("voided_at", null)');
  });

  it("shows them apart from cash and receipt totals", () => {
    expect(page).toContain("getCardPaidOutsForShifts(session, shiftIds)");
    expect(document).toContain("Total card paid-outs");
    for (const source of [page, document]) {
      expect(source).not.toMatch(/net_cash_movement\s*[-+]\s*cardPaidOuts/);
      expect(source).not.toMatch(/total_operational_receipts\s*[-+]\s*cardPaidOuts/);
    }
  });
});

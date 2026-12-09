import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const data = read("src/lib/business-day-data.ts");
const page = read("src/app/admin/business-days/[id]/report/page.tsx");

describe("business day late offline orders", () => {
  it("reads only this tenant's completed late orders of the day's shifts synced after close", () => {
    const body = data.slice(data.indexOf("export async function getLateOrdersAfterDayClose"));
    expect(body).toContain('.from("orders")');
    expect(body).toContain('.eq("restaurant_id", session.restaurantId)');
    expect(body).toContain('.eq("late_shift_entry", true)');
    expect(body).toContain('.eq("status", "Completed")');
    expect(body).toContain('.in("shift_id", shiftIds)');
    expect(body).toContain('.gte("created_at", dayClosedAtIso)');
  });

  it("uses the time the day report was generated as the cut-off", () => {
    expect(page).toContain("getLateOrdersAfterDayClose(session, shiftIds, report.report_generated_at)");
  });
});

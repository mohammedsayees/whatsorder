import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const data = read("src/lib/business-day-data.ts");
const page = read("src/app/admin/shifts/page.tsx");

describe("day report link on previous shifts", () => {
  it("looks up only this tenant's closed days, and none for staff", () => {
    const body = data.slice(data.indexOf("export async function getClosedBusinessDayIds"));
    expect(body).toContain('session.role === "staff"');
    expect(body).toContain('.from("business_days")');
    expect(body).toContain('.eq("restaurant_id", session.restaurantId)');
    expect(body).toContain('.eq("status", "closed")');
  });

  it("links a shift to its day report only when that day is closed", () => {
    expect(page).toContain("getClosedBusinessDayIds(session, previousShifts.map((shift) => shift.business_day_id))");
    expect(page).toContain("shift.business_day_id && closedDayIds.has(shift.business_day_id)");
    expect(page).toContain("href={`/admin/business-days/${shift.business_day_id}/report`}");
  });
});

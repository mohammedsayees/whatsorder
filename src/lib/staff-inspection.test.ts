import { describe, expect, it } from "vitest";
import { buildInspectionPack } from "./staff-inspection";

const today = "2026-12-20";
const member = (id: string, full_name: string, extra: Record<string, unknown> = {}) => ({
  id,
  full_name,
  job_title: null,
  status: "active" as const,
  document_profile: "food_handler" as const,
  ...extra
});
const doc = (id: string, staff_id: string, document_type: string, expires_on: string | null, document_number = "HC-1") => ({
  id,
  staff_id,
  document_type: document_type as "health_card",
  document_label: null,
  document_number,
  expires_on
});

describe("inspection pack", () => {
  const staff = [
    member("a", "Ali"),
    member("b", "Bina"),
    member("c", "Chen"),
    member("r", "Rider", { document_profile: "rider" }),
    member("l", "Left", { status: "left" })
  ];
  const documents = [
    doc("a1", "a", "health_card", "2027-06-01"),
    doc("a2", "a", "food_safety_cert", "2027-01-10"),
    doc("b-old", "b", "health_card", "2026-01-01"),
    doc("b-new", "b", "health_card", "2028-01-01", "HC-NEW"),
    doc("c1", "c", "health_card", "2026-12-19")
  ];

  it("lists current food handlers only, with the current copy of each card", () => {
    const pack = buildInspectionPack({ staff, documents, today, clockedIn: new Set(), rostered: new Set() });
    expect(pack.rows.map((row) => row.member.id).sort()).toEqual(["a", "b", "c"]);
    const bina = pack.rows.find((row) => row.member.id === "b");
    expect(bina?.checks.health_card).toMatchObject({ status: "valid", document: { document_number: "HC-NEW" } });
    expect(bina?.checks.food_safety_cert.status).toBe("missing");
  });

  it("marks valid, renew soon, expired and missing, and counts who is ready", () => {
    const pack = buildInspectionPack({ staff, documents, today, clockedIn: new Set(), rostered: new Set() });
    const ali = pack.rows.find((row) => row.member.id === "a");
    expect(ali?.checks.health_card.status).toBe("valid");
    expect(ali?.checks.food_safety_cert).toMatchObject({ status: "renew_soon", days: 21 });
    expect(ali?.ready).toBe(true);
    const chen = pack.rows.find((row) => row.member.id === "c");
    expect(chen?.checks.health_card).toMatchObject({ status: "expired", days: -1 });
    expect(pack).toMatchObject({ total: 3, ready: 1, needsAttention: 2 });
  });

  it("puts those not ready first, then those on duty, and can show only today's team", () => {
    const pack = buildInspectionPack({
      staff,
      documents,
      today,
      clockedIn: new Set(["c"]),
      rostered: new Set(["a"])
    });
    expect(pack.rows.map((row) => [row.member.id, row.onDuty])).toEqual([
      ["c", "clocked_in"],
      ["b", null],
      ["a", "rostered"]
    ]);
    const onDuty = buildInspectionPack({
      staff,
      documents,
      today,
      clockedIn: new Set(["c"]),
      rostered: new Set(["a"]),
      onDutyOnly: true
    });
    expect(onDuty.rows.map((row) => row.member.id)).toEqual(["c", "a"]);
    expect(onDuty).toMatchObject({ total: 2, ready: 1 });
  });
});

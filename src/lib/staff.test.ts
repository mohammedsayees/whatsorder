import { describe, expect, it } from "vitest";
import {
  buildStaffLinkMessage,
  canManageStaff,
  canViewStaffDocumentFiles,
  canViewStaffSalaries,
  daysUntil,
  fileSizeLabel,
  maskDocumentNumber,
  REQUIRED_STAFF_DOCUMENTS,
  currentDocumentIds,
  documentAlerts,
  documentChecklist,
  documentDisplayName,
  documentExpiryStage,
  documentExpiryState,
  parseDocumentProfile,
  summarizeChecklist,
  expiryPhrase,
  maskIban,
  monthlyGross,
  normalizeIban,
  parseDateKey,
  parseStaffMoney,
  serviceLength,
  serviceLengthLabel,
  validateStaffProfile,
  type StaffDocument
} from "@/lib/staff";

const doc = (overrides: Partial<StaffDocument>): StaffDocument => ({
  id: "d1",
  restaurant_id: "r1",
  staff_id: "s1",
  document_type: "visa",
  document_label: null,
  document_number: null,
  issued_on: null,
  expires_on: null,
  note: null,
  ...overrides
});

const baseProfile = {
  full_name: "  Ali Khan ",
  phone: "971501234567",
  job_title: "Barista",
  employment_type: "full_time",
  joining_date: "2025-03-10",
  probation_end_date: "",
  status: "active",
  leaving_date: "",
  notes: ""
};

describe("staff roles", () => {
  it("lets owners, admins and managers manage staff, but not dashboard staff", () => {
    expect(canManageStaff("owner")).toBe(true);
    expect(canManageStaff("restaurant_admin")).toBe(true);
    expect(canManageStaff("manager")).toBe(true);
    expect(canManageStaff("staff")).toBe(false);
  });

  it("limits salaries to the restaurant's owners", () => {
    expect(canViewStaffSalaries("owner")).toBe(true);
    expect(canViewStaffSalaries("restaurant_admin")).toBe(true);
    expect(canViewStaffSalaries("manager")).toBe(false);
    expect(canViewStaffSalaries("staff")).toBe(false);
  });
});

describe("document scans", () => {
  it("limits scans to the restaurant's owners", () => {
    expect(canViewStaffDocumentFiles("owner")).toBe(true);
    expect(canViewStaffDocumentFiles("restaurant_admin")).toBe(true);
    expect(canViewStaffDocumentFiles("manager")).toBe(false);
    expect(canViewStaffDocumentFiles("staff")).toBe(false);
  });

  it("masks ID numbers to the last four characters", () => {
    expect(maskDocumentNumber("784-1990-1234567-1")).toBe("•••• 67-1");
    expect(maskDocumentNumber("N 1234 567")).toBe("•••• 4567");
    expect(maskDocumentNumber("123")).toBe("••••");
    expect(maskDocumentNumber(null)).toBeNull();
    expect(maskDocumentNumber("  ")).toBeNull();
  });

  it("labels file sizes", () => {
    expect(fileSizeLabel(200)).toBe("1 KB");
    expect(fileSizeLabel(250 * 1024)).toBe("250 KB");
    expect(fileSizeLabel(3.4 * 1024 * 1024)).toBe("3.4 MB");
  });
});

describe("dates", () => {
  it("parses only real calendar dates", () => {
    expect(parseDateKey("2026-02-28")).toBe("2026-02-28");
    expect(parseDateKey("2026-02-30")).toBeNull();
    expect(parseDateKey("28/02/2026")).toBeNull();
    expect(parseDateKey("")).toBeNull();
  });

  it("counts days across months and years", () => {
    expect(daysUntil("2027-01-01", "2026-12-31")).toBe(1);
    expect(daysUntil("2026-12-01", "2026-12-06")).toBe(-5);
  });
});

describe("document expiry", () => {
  const today = "2026-12-06";

  it("classifies expiry dates", () => {
    expect(documentExpiryState(null, today)).toBe("none");
    expect(documentExpiryState("2026-12-05", today)).toBe("expired");
    expect(documentExpiryState("2026-12-06", today)).toBe("expiring");
    expect(documentExpiryState("2027-01-05", today)).toBe("expiring");
    expect(documentExpiryState("2027-02-04", today)).toBe("expiring");
    expect(documentExpiryState("2027-02-05", today)).toBe("valid");
  });

  it("phrases expiry in plain words", () => {
    expect(expiryPhrase("2026-12-01", today)).toBe("expired 5 days ago");
    expect(expiryPhrase("2026-12-05", today)).toBe("expired yesterday");
    expect(expiryPhrase("2026-12-06", today)).toBe("expires today");
    expect(expiryPhrase("2026-12-07", today)).toBe("expires tomorrow");
    expect(expiryPhrase("2026-12-20", today)).toBe("expires in 14 days");
  });

  it("names custom documents by their label", () => {
    expect(documentDisplayName({ document_type: "other", document_label: " Driving licence " })).toBe(
      "Driving licence"
    );
    expect(documentDisplayName({ document_type: "emirates_id", document_label: "x" })).toBe("Emirates ID");
  });

  it("lists urgent documents first and skips staff who have left", () => {
    const staff = [
      { id: "s1", full_name: "Ali", status: "active" as const },
      { id: "s2", full_name: "Bina", status: "left" as const },
      { id: "s3", full_name: "Chen", status: "on_notice" as const }
    ];
    const alerts = documentAlerts(
      staff,
      [
        doc({ id: "a", staff_id: "s1", expires_on: "2026-12-20" }),
        doc({ id: "b", staff_id: "s2", expires_on: "2026-11-01" }),
        doc({ id: "c", staff_id: "s3", expires_on: "2026-12-01" }),
        doc({ id: "d", staff_id: "s1", document_type: "passport", expires_on: "2027-06-01" }),
        doc({ id: "e", staff_id: "s1", expires_on: null })
      ],
      today
    );
    expect(alerts.map((alert) => [alert.document.id, alert.state, alert.stage, alert.days])).toEqual([
      ["c", "expired", "expired", -5],
      ["a", "expiring", 30, 14]
    ]);
  });

  it("puts documents into 7, 30 and 60 day reminder stages", () => {
    expect(documentExpiryStage(-1)).toBe("expired");
    expect(documentExpiryStage(0)).toBe(7);
    expect(documentExpiryStage(7)).toBe(7);
    expect(documentExpiryStage(8)).toBe(30);
    expect(documentExpiryStage(30)).toBe(30);
    expect(documentExpiryStage(60)).toBe(60);
    expect(documentExpiryStage(61)).toBeNull();
  });

  it("stops alerting on a copy that has been renewed", () => {
    const staff = [{ id: "s1", full_name: "Ali", status: "active" as const }];
    const documents = [
      doc({ id: "old", document_type: "health_card", expires_on: "2026-12-01" }),
      doc({ id: "new", document_type: "health_card", expires_on: "2028-12-01" }),
      doc({ id: "x1", document_type: "other", document_label: "Gym pass", expires_on: "2026-12-02" }),
      doc({ id: "x2", document_type: "other", document_label: "Locker key", expires_on: "2027-12-01" })
    ];
    expect([...currentDocumentIds(documents)].sort()).toEqual(["new", "x1", "x2"]);
    expect(documentAlerts(staff, documents, today).map((alert) => alert.document.id)).toEqual(["x1"]);
  });

  it("never lets a copy without an expiry date hide a dated one", () => {
    const documents = [
      doc({ id: "a", document_type: "passport", expires_on: "2026-12-10" }),
      doc({ id: "b", document_type: "passport", expires_on: null })
    ];
    expect([...currentDocumentIds(documents)]).toEqual(["a"]);
  });
});

describe("document checklist", () => {
  const today = "2026-12-06";

  it("requires food safety documents for food handlers and licences for riders", () => {
    expect(REQUIRED_STAFF_DOCUMENTS.food_handler).toEqual(
      expect.arrayContaining(["emirates_id", "passport", "health_card", "food_safety_cert", "health_insurance"])
    );
    expect(REQUIRED_STAFF_DOCUMENTS.rider).toEqual(expect.arrayContaining(["driving_licence", "rider_permit"]));
    expect(REQUIRED_STAFF_DOCUMENTS.rider).not.toContain("food_safety_cert");
    expect(REQUIRED_STAFF_DOCUMENTS.none).toEqual([]);
  });

  it("marks each required document on file, expired or missing", () => {
    const items = documentChecklist(
      "office",
      [
        doc({ id: "e", document_type: "emirates_id", expires_on: "2028-01-01" }),
        doc({ id: "p-old", document_type: "passport", expires_on: "2026-01-01" }),
        doc({ id: "p-new", document_type: "passport", expires_on: "2026-11-01" }),
        doc({ id: "c", document_type: "labour_contract", expires_on: null }),
        doc({ id: "o", document_type: "other", document_label: "Labour card" })
      ],
      today
    );
    expect(items.map((item) => [item.type, item.status, item.document?.id ?? null])).toEqual([
      ["emirates_id", "ok", "e"],
      ["passport", "expired", "p-new"],
      ["labour_card", "missing", null],
      ["labour_contract", "ok", "c"],
      ["health_insurance", "missing", null]
    ]);
    expect(summarizeChecklist(items)).toEqual({
      required: 5,
      onFile: 2,
      missing: ["labour_card", "health_insurance"]
    });
  });

  it("falls back to the food handler checklist for unknown profiles", () => {
    expect(parseDocumentProfile("rider")).toBe("rider");
    expect(parseDocumentProfile("chef")).toBe("food_handler");
    expect(parseDocumentProfile(null)).toBe("food_handler");
  });
});

describe("service length", () => {
  it("counts completed months", () => {
    expect(serviceLength("2025-03-10", "2026-12-06")).toEqual({ years: 1, months: 8 });
    expect(serviceLength("2025-03-10", "2026-03-10")).toEqual({ years: 1, months: 0 });
    expect(serviceLength("2026-12-01", "2026-12-06")).toEqual({ years: 0, months: 0 });
  });

  it("labels service length", () => {
    expect(serviceLengthLabel("2025-03-10", "2026-12-06")).toBe("1 yr 8 mo");
    expect(serviceLengthLabel("2026-12-01", "2026-12-06")).toBe("Under 1 mo");
    expect(serviceLengthLabel("2027-01-01", "2026-12-06")).toBe("Starts soon");
  });
});

describe("salary helpers", () => {
  it("normalizes and masks IBANs", () => {
    expect(normalizeIban("ae07 0331 2345 6789 0123 456")).toBe("AE070331234567890123456");
    expect(normalizeIban("")).toBeNull();
    expect(normalizeIban("12345")).toBe("invalid");
    expect(maskIban("AE070331234567890123456")).toBe("•••• 3456");
    expect(maskIban(null)).toBe("–");
  });

  it("adds salary components without float drift", () => {
    expect(
      monthlyGross({ basic_amount: 1500.1, housing_allowance: 500.2, transport_allowance: 0.1, other_allowance: 0 })
    ).toBe(2000.4);
  });

  it("parses money amounts", () => {
    expect(parseStaffMoney("")).toBe(0);
    expect(parseStaffMoney("2,500.50")).toBe(2500.5);
    expect(parseStaffMoney("-5")).toBeNull();
    expect(parseStaffMoney("1.234")).toBeNull();
  });
});

describe("validateStaffProfile", () => {
  it("accepts and trims a valid profile", () => {
    const result = validateStaffProfile(baseProfile);
    expect(result).toEqual({
      ok: true,
      value: expect.objectContaining({
        full_name: "Ali Khan",
        job_title: "Barista",
        probation_end_date: null,
        leaving_date: null,
        notes: null
      })
    });
  });

  it("keeps a valid documents checklist and defaults the rest", () => {
    expect(validateStaffProfile({ ...baseProfile, document_profile: "rider" })).toMatchObject({
      ok: true,
      value: { document_profile: "rider" }
    });
    expect(validateStaffProfile(baseProfile)).toMatchObject({ ok: true, value: { document_profile: "food_handler" } });
  });

  it("rejects bad input", () => {
    expect(validateStaffProfile({ ...baseProfile, full_name: " " })).toMatchObject({ ok: false });
    expect(validateStaffProfile({ ...baseProfile, phone: "12" })).toMatchObject({ ok: false });
    expect(validateStaffProfile({ ...baseProfile, joining_date: "" })).toMatchObject({ ok: false });
    expect(validateStaffProfile({ ...baseProfile, probation_end_date: "2025-01-01" })).toMatchObject({
      ok: false
    });
  });

  it("accepts an optional usual day off", () => {
    expect(validateStaffProfile({ ...baseProfile, weekly_day_off: "5" })).toMatchObject({
      ok: true,
      value: { weekly_day_off: 5 }
    });
    expect(validateStaffProfile(baseProfile)).toMatchObject({ ok: true, value: { weekly_day_off: null } });
    expect(validateStaffProfile({ ...baseProfile, weekly_day_off: "8" })).toMatchObject({ ok: false });
  });

  it("requires a last working day for staff who have left", () => {
    expect(validateStaffProfile({ ...baseProfile, status: "left" })).toMatchObject({ ok: false });
    expect(
      validateStaffProfile({ ...baseProfile, status: "left", leaving_date: "2026-11-30" })
    ).toMatchObject({ ok: true });
  });
});

describe("buildStaffLinkMessage", () => {
  it("greets by first name and warns against sharing", () => {
    const message = buildStaffLinkMessage({
      staffName: "Ali Khan",
      restaurantName: "Chai Xpress",
      url: "https://example.com/staff/abc"
    });
    expect(message).toContain("Hi Ali,");
    expect(message).toContain("https://example.com/staff/abc");
    expect(message).toContain("don't share");
    expect(message).toContain("Get the staff app");
  });
});

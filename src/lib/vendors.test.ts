import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  billSupplierFromForm,
  choiceForName,
  friendlyBillError,
  friendlyVendorError,
  idsFromForm,
  possibleDuplicates,
  rememberedFor,
  paidOutPayeeFromForm,
  searchVendors,
  toVendorOptions,
  vendorErrorMessages,
  vendorNameKey
} from "@/lib/vendors";

const id = "11111111-1111-4111-8111-111111111111";
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const readMigration = (name: string) =>
  readFileSync(join(process.cwd(), "supabase/migrations", name), "utf8");
const migration = readMigration("20270125090000_vendors_phase1.sql");
const mergeMigration = readMigration("20270126090000_vendor_history_and_merge.sql");

describe("vendor search", () => {
  const vendors = toVendorOptions(
    [
      { id: "a", name: "Golden Bakery" },
      { id: "b", name: "Al Noor Vegetables" },
      { id: "c", name: "City Gas" }
    ],
    new Map([["a", "2026-12-01T00:00:00Z"], ["c", "2026-12-20T00:00:00Z"]])
  );

  it("lists recently paid vendors first, then the rest A to Z", () => {
    const result = searchVendors(vendors, "  ");
    expect(result.recent.map((vendor) => vendor.id)).toEqual(["c", "a"]);
    expect(result.others.map((vendor) => vendor.id)).toEqual(["b"]);
    expect(result.addName).toBeNull();
  });

  it("keeps vendors beyond the recent limit in the main list", () => {
    const options = toVendorOptions(
      [{ id: "a", name: "A" }, { id: "b", name: "B" }],
      new Map([["a", "2026-12-01T00:00:00Z"], ["b", "2026-12-02T00:00:00Z"]]), 1
    );
    expect(searchVendors(options, "").others.map((vendor) => vendor.id)).toEqual(["a"]);
  });

  it("shows similar names before offering a new vendor", () => {
    const result = searchVendors(vendors, " Al  Noor Meat ");
    expect(result.others).toEqual([]);
    expect(result.similar.map((vendor) => vendor.id)).toEqual(["b"]);
    expect(result.addName).toBe("Al Noor Meat");
  });

  it("never offers a duplicate that differs by case or spaces", () => {
    const result = searchVendors(vendors, "city   GAS");
    expect(result.exact?.id).toBe("c");
    expect(result.addName).toBeNull();
    expect(vendorNameKey(" City\u00a0 Gas ")).toBe("city gas");
  });
});

describe("merged vendors", () => {
  const vendors = toVendorOptions(
    [{ id: "a", name: "Al Noor Vegetables", otherNames: ["Noor Shop"] }, { id: "b", name: "City Gas" }],
    new Map()
  );

  it("finds the kept vendor by an old name and never offers to add it again", () => {
    expect(searchVendors(vendors, "noor sh").others.map((vendor) => vendor.id)).toEqual(["a"]);
    const exact = searchVendors(vendors, " NOOR  shop");
    expect(exact.exact?.id).toBe("a");
    expect(exact.addName).toBeNull();
  });
});

describe("possible duplicates", () => {
  const pairs = (...names: string[]) =>
    possibleDuplicates(names.map((name) => ({ id: name, name }))).map((pair) => pair.map(({ name }) => name));

  it("pairs names whose words all match, in any order", () => {
    expect(pairs("Al Noor Veg", "City Gas", "Vegetables Al Noor")).toEqual([["Al Noor Veg", "Vegetables Al Noor"]]);
    expect(pairs("Fresh Milk Trading", "milk")).toHaveLength(1);
  });

  it("ignores names that only share a common word", () => {
    expect(pairs("City Gas", "City Bakery", "Gulf Trading", "Fresh Trading", "A B")).toEqual([]);
  });

  it("stops at the limit", () => {
    expect(pairs("milk a", "milk b", "milk c", "milk d")).toHaveLength(5);
  });
});

describe("bulk ids", () => {
  it("reads unique ids and refuses anything else", () => {
    expect(idsFromForm(`${id},${id}`)).toEqual([id]);
    expect(idsFromForm("")).toEqual([]);
    expect(idsFromForm(null)).toEqual([]);
    expect(idsFromForm(`${id},1 or true`)).toBeNull();
  });
});

describe("paid-out payee", () => {
  it("treats a form from before this feature as Other", () => {
    expect(paidOutPayeeFromForm(form({ reason: " Milk " }))).toEqual({ type: "other", reason: "Milk" });
  });

  it("reads an existing vendor, a new vendor and a note", () => {
    expect(paidOutPayeeFromForm(form({ payee: "vendor", vendor_id: id, vendor_name: "x", vendor_note: " inv 1 " })))
      .toEqual({ type: "vendor", vendorId: id, vendorName: null, note: "inv 1" });
    expect(paidOutPayeeFromForm(form({ payee: "vendor", vendor_name: " Al   Noor " })))
      .toEqual({ type: "vendor", vendorId: null, vendorName: "Al Noor", note: null });
  });

  it("refuses a missing vendor and text that is too long", () => {
    expect(paidOutPayeeFromForm(form({ payee: "vendor", vendor_id: "nope" })).type).toBe("invalid");
    expect(paidOutPayeeFromForm(form({ payee: "vendor", vendor_name: "n".repeat(121) })).type).toBe("invalid");
    expect(paidOutPayeeFromForm(form({ payee: "vendor", vendor_id: id, vendor_note: "n".repeat(171) })).type).toBe("invalid");
  });
});

describe("vendors migration", () => {
  it("raises exactly the messages the app knows", () => {
    for (const message of vendorErrorMessages) {
      expect(migration + mergeMigration).toContain(message.replaceAll("'", "''"));
    }
    expect(friendlyVendorError("ERROR: Vendor not found")).toBe("Vendor not found");
    expect(friendlyVendorError("duplicate key value")).toContain("could not be saved");
    expect(friendlyVendorError("deadlock detected")).toContain("Try again");
  });

  it("does not redefine shift cash, close or report functions", () => {
    for (const name of [
      "add_shift_cash_paid_out", "add_shift_card_paid_out", "calculate_restaurant_shift_summary",
      "void_shift_cash_paid_out", "refresh_closed_shift_report", "shift_report_itemized_entries"
    ]) {
      expect(migration + mergeMigration).not.toContain(`function public.${name}`);
    }
  });

  it("keeps vendors read-only for browsers", () => {
    expect(migration).toContain("alter table public.vendors enable row level security");
    expect(migration).toContain("revoke all on table public.vendors from public, anon, authenticated");
    expect(migration).not.toMatch(/on public\.vendors for (insert|update|delete|all)/);
    expect(mergeMigration).toContain("alter table public.vendor_ignored_texts enable row level security");
    expect(mergeMigration).not.toMatch(/on public\.vendor\w* for (insert|update|delete|all)/);
  });
});

describe("vendors on bills", () => {
  const vendors = toVendorOptions([{ id: "v1", name: "Al Noor Vegetables", otherNames: ["Noor Shop"] }], new Map());
  it("chooses a scanned name only when it is the same", () => {
    expect(choiceForName(vendors, "AL NOOR  vegetables")).toEqual({ type: "existing", id: "v1", name: "Al Noor Vegetables" });
    expect(choiceForName(vendors, "noor shop")).toMatchObject({ type: "existing", id: "v1" });
    expect(choiceForName(vendors, "Al Noor Veg")).toEqual({ type: "text", name: "Al Noor Veg" });
    expect(choiceForName(vendors, "x".repeat(200))).toEqual({ type: "text", name: "x".repeat(160) });
    expect(choiceForName(vendors, " ")).toEqual({ type: "none" });
    expect(choiceForName(vendors, null)).toEqual({ type: "none" });
  });

  it("reads a chosen vendor, a new one, plain text, and an old form", () => {
    expect(billSupplierFromForm(form({ vendor_id: id, supplier_name: "x" }))).toEqual({ type: "vendor", vendorId: id, vendorName: null });
    expect(billSupplierFromForm(form({ vendor_id: "", vendor_name: " New  Shop " }))).toEqual({ type: "vendor", vendorId: null, vendorName: "New Shop" });
    expect(billSupplierFromForm(form({ supplier_name: " Shop " }))).toEqual({ type: "text", supplierName: "Shop" });
    expect(billSupplierFromForm(form({}))).toEqual({ type: "text", supplierName: null });
    expect(billSupplierFromForm(form({ vendor_name: "x".repeat(121) })).type).toBe("invalid");
    expect(billSupplierFromForm(form({ supplier_name: "x".repeat(161) })).type).toBe("invalid");
  });

  it("fills in the usual category, then the last one, and only active ones", () => {
    const entry = { usualCategoryId: "usual", lastCategoryId: "last", lastPaymentMethod: "card" };
    const memory = { byVendor: { v1: entry }, byName: { "plain shop": { ...entry, usualCategoryId: null } } };
    const vendor = { type: "existing", id: "v1", name: "A" } as const;
    expect(rememberedFor(memory, vendor, ["usual", "last"])).toEqual({ categoryId: "usual", usual: true, paymentMethod: "card" });
    expect(rememberedFor(memory, vendor, ["last"])).toMatchObject({ categoryId: "last", usual: false });
    expect(rememberedFor(memory, vendor, [])).toBeNull();
    expect(rememberedFor(memory, { type: "text", name: "Plain  SHOP" }, ["last"])).toMatchObject({ categoryId: "last" });
    expect(rememberedFor(memory, { type: "none" }, ["last"])).toBeNull();
  });

  it("never shows a raw database message", () => {
    expect(friendlyBillError("This vendor is inactive. Ask a manager, or record it as Other")).toContain("save the bill without a vendor");
    expect(friendlyBillError("This bill is matched to a shift payment")).toContain("Undo the match");
    expect(friendlyBillError("Vendor not found")).toBe("Vendor not found");
    expect(friendlyBillError("deadlock detected")).toContain("Try again");
    expect(friendlyBillError('relation "x" does not exist')).toBe("The change could not be saved. Refresh and try again.");
  });
});

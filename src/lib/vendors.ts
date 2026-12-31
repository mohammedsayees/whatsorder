// Pure helpers for vendors on paid-outs. Safe for client components.

export const VENDOR_NAME_MAX = 120;
export const VENDOR_NOTE_MAX = 170;
export const PAID_OUT_REASON_MAX = 300;

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** All a cashier's browser gets: no phone, tax number or totals. */
export type VendorOption = {
  id: string;
  name: string;
  /** One of the vendors paid most recently, in order; null otherwise. */
  recentRank: number | null;
  /** Names of vendors merged into this one; searching them finds it. */
  otherNames?: string[];
};

export type VendorChoice =
  | { type: "none" }
  | { type: "existing"; id: string; name: string }
  | { type: "new"; name: string }
  /** Bills only: a supplier name kept as text, without a vendor. */
  | { type: "text"; name: string };

export function cleanVendorName(name: string) {
  return name.replace(/\s+/g, " ").trim();
}

/** Matches public.vendor_name_key in the database, which has the final say. */
export function vendorNameKey(name: string) {
  return cleanVendorName(name).toLowerCase();
}

export function toVendorOptions(
  vendors: Array<{ id: string; name: string; otherNames?: string[] }>,
  lastPaidAt: ReadonlyMap<string, string>,
  recentLimit = 6
): VendorOption[] {
  const recent = vendors
    .filter((vendor) => lastPaidAt.has(vendor.id))
    .sort((a, b) => Date.parse(lastPaidAt.get(b.id)!) - Date.parse(lastPaidAt.get(a.id)!))
    .slice(0, recentLimit)
    .map((vendor) => vendor.id);
  return [...vendors]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ id, name, otherNames }) => {
      const rank = recent.indexOf(id);
      return {
        id, name, recentRank: rank === -1 ? null : rank,
        ...(otherNames?.length ? { otherNames } : {})
      };
    });
}

export type VendorSearch = {
  recent: VendorOption[];
  others: VendorOption[];
  /** Shares a word with the search but doesn't contain it: a likely duplicate. */
  similar: VendorOption[];
  exact: VendorOption | null;
  /** Name to offer as a new vendor, or null. */
  addName: string | null;
};

const nameKeys = (vendor: VendorOption) => [vendor.name, ...(vendor.otherNames ?? [])].map(vendorNameKey);
const searchWords = (key: string) => key.split(" ").filter((word) => word.length >= 3);
const wordsMatch = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);

export function searchVendors(vendors: VendorOption[], query: string): VendorSearch {
  const key = vendorNameKey(query);
  if (!key) {
    return {
      recent: vendors.filter((vendor) => vendor.recentRank !== null)
        .sort((a, b) => a.recentRank! - b.recentRank!),
      others: vendors.filter((vendor) => vendor.recentRank === null),
      similar: [],
      exact: null,
      addName: null
    };
  }
  const exact = vendors.find((vendor) => nameKeys(vendor).includes(key)) ?? null;
  const matches = vendors.filter((vendor) => nameKeys(vendor).some((name) => name.includes(key)));
  const words = searchWords(key);
  const similar = exact ? [] : vendors.filter((vendor) =>
    !matches.includes(vendor) &&
    nameKeys(vendor).flatMap(searchWords).some((word) => words.some((other) => wordsMatch(word, other)))
  ).slice(0, 5);
  const addName = cleanVendorName(query);
  return {
    recent: [],
    others: matches,
    similar,
    exact,
    addName: exact || addName.length > VENDOR_NAME_MAX ? null : addName
  };
}

/**
 * Pairs that may be the same supplier: every word of the shorter name matches
 * a word of the other ("Al Noor Veg", "Al Noor Vegetables"). Stricter than the
 * picker, which only needs one shared word: "City Gas" and "City Bakery" are
 * worth showing while typing, but not worth a warning.
 */
export function possibleDuplicates<Vendor extends { id: string; name: string }>(
  vendors: Vendor[],
  limit = 5
): Array<[Vendor, Vendor]> {
  const withWords = vendors.map((vendor) => ({ vendor, words: searchWords(vendorNameKey(vendor.name)) }))
    .filter(({ words }) => words.length > 0);
  const pairs: Array<[Vendor, Vendor]> = [];
  for (let i = 0; i < withWords.length; i++) {
    for (let j = i + 1; j < withWords.length; j++) {
      const [short, long] = withWords[i].words.length <= withWords[j].words.length
        ? [withWords[i], withWords[j]] : [withWords[j], withWords[i]];
      if (short.words.every((word) => long.words.some((other) => wordsMatch(word, other)))) {
        pairs.push([withWords[i].vendor, withWords[j].vendor]);
        if (pairs.length === limit) return pairs;
      }
    }
  }
  return pairs;
}

/** One group of old paid-outs with the same text. */
export type UntaggedGroup = {
  textKey: string;
  reason: string;
  payments: number;
  amount: number;
  firstAt: string;
  lastAt: string;
};

export type UntaggedPaidOut = { id: string; kind: "cash" | "card"; amount: number; recordedAt: string };

/** The most payments one save accepts, as in set_vendor_for_paid_outs. */
export const BULK_PAID_OUT_MAX = 500;

/** Reads a comma-separated list of ids; null if any of it isn't an id. */
export function idsFromForm(value: FormDataEntryValue | null): string[] | null {
  const ids = String(value ?? "").split(",").filter(Boolean);
  return ids.every((id) => UUID.test(id)) ? [...new Set(ids)] : null;
}

export type PaidOutPayee =
  | { type: "vendor"; vendorId: string | null; vendorName: string | null; note: string | null }
  | { type: "other"; reason: string }
  | { type: "invalid"; error: string };

/** Who a paid-out form says was paid. A form without `payee` (an old tab) is Other. */
export function paidOutPayeeFromForm(formData: FormData): PaidOutPayee {
  const text = (key: string) => String(formData.get(key) ?? "").trim();
  if (text("payee") !== "vendor") {
    return { type: "other", reason: text("reason").slice(0, PAID_OUT_REASON_MAX) };
  }
  const id = text("vendor_id");
  const name = cleanVendorName(text("vendor_name"));
  const note = text("vendor_note");
  if (!UUID.test(id) && !name) return { type: "invalid", error: "Choose a vendor, or add a new one." };
  if (name.length > VENDOR_NAME_MAX) {
    return { type: "invalid", error: `Vendor names can be up to ${VENDOR_NAME_MAX} characters.` };
  }
  if (note.length > VENDOR_NOTE_MAX) {
    return { type: "invalid", error: `Notes can be up to ${VENDOR_NOTE_MAX} characters.` };
  }
  return {
    type: "vendor",
    vendorId: UUID.test(id) ? id : null,
    vendorName: UUID.test(id) ? null : name,
    note: note || null
  };
}

/** What a bill form says the bill is from. An old tab posts only supplier_name. */
export type BillSupplier =
  | { type: "vendor"; vendorId: string | null; vendorName: string | null }
  | { type: "text"; supplierName: string | null }
  | { type: "invalid"; error: string };

export const SUPPLIER_NAME_MAX = 160;

export function billSupplierFromForm(formData: FormData): BillSupplier {
  const id = String(formData.get("vendor_id") ?? "").trim();
  const name = cleanVendorName(String(formData.get("vendor_name") ?? ""));
  if (UUID.test(id)) return { type: "vendor", vendorId: id, vendorName: null };
  if (name.length > VENDOR_NAME_MAX) {
    return { type: "invalid", error: `Vendor names can be up to ${VENDOR_NAME_MAX} characters.` };
  }
  if (name) return { type: "vendor", vendorId: null, vendorName: name };
  const supplier = String(formData.get("supplier_name") ?? "").trim();
  return supplier.length > SUPPLIER_NAME_MAX
    ? { type: "invalid", error: `Supplier names can be up to ${SUPPLIER_NAME_MAX} characters.` }
    : { type: "text", supplierName: supplier || null };
}

/** The vendor for a name read from a bill: only an exact name is chosen. */
export function choiceForName(vendors: VendorOption[], name: string | null | undefined): VendorChoice {
  const text = cleanVendorName(name ?? "").slice(0, SUPPLIER_NAME_MAX);
  if (!text) return { type: "none" };
  const { exact } = searchVendors(vendors, text);
  return exact ? { type: "existing", id: exact.id, name: exact.name } : { type: "text", name: text };
}

export type SupplierMemoryEntry = {
  /** The category set on the vendor. */
  usualCategoryId: string | null;
  /** From the latest saved bill. */
  lastCategoryId: string | null;
  lastPaymentMethod: string | null;
};

export type SupplierMemory = {
  byVendor: Record<string, SupplierMemoryEntry>;
  /** For names without a vendor, by vendorNameKey. */
  byName: Record<string, SupplierMemoryEntry>;
};

export const emptySupplierMemory: SupplierMemory = { byVendor: {}, byName: {} };

/** What to fill in for a supplier: the vendor's usual category, then the last one used. */
export function rememberedFor(memory: SupplierMemory, choice: VendorChoice, activeCategoryIds: string[]) {
  const entry = choice.type === "existing" ? memory.byVendor[choice.id]
    : choice.type === "none" ? undefined
    : memory.byName[vendorNameKey(choice.name)];
  if (!entry) return null;
  const active = (id: string | null) => id !== null && activeCategoryIds.includes(id) ? id : null;
  const usual = active(entry.usualCategoryId);
  const categoryId = usual ?? active(entry.lastCategoryId);
  return categoryId ? { categoryId, usual: usual !== null, paymentMethod: entry.lastPaymentMethod } : null;
}

/** Database messages that are safe to show as they are. */
export const vendorErrorMessages = [
  "Choose a vendor or add a new one",
  "Vendor not found",
  "Vendor names can be up to 120 characters",
  "Notes can be up to 170 characters",
  "This vendor is inactive. Ask a manager, or record it as Other",
  "Only the shift opener or restaurant management can change a vendor",
  "Only restaurant management can change a vendor after shift close",
  "Only restaurant management can change the vendor of a bill payment",
  "A salary advance has no vendor",
  "A voided paid-out can't be changed",
  "Only restaurant management can manage vendors",
  "Enter a vendor name of up to 120 characters",
  "A vendor with this name already exists",
  "Choose an active expense category",
  "This vendor was already merged into another one",
  "The vendor to keep is inactive. Reactivate it first",
  "Choose two different vendors",
  "Choose at least one payment",
  "Choose up to 500 payments at a time",
  "These payments were already changed. Refresh and try again"
];

export function friendlyVendorError(message?: string) {
  if (message?.includes("deadlock detected")) return "Someone else is changing this vendor. Try again.";
  return vendorErrorMessages.find((known) => message?.includes(known))
    ?? "The vendor could not be saved. Refresh and try again.";
}

const billErrorMessages = [
  "The paid date can't be in the future",
  "Choose how it was paid",
  "This bill was deleted",
  "Check this bill first",
  "This bill is already paid or partly paid",
  "This bill is not marked as paid"
];

/** The same for vendors on bills, and for marking a bill as paid. */
export function friendlyBillError(message?: string) {
  if (message?.includes("This vendor is inactive")) {
    return "This vendor is inactive. Choose another one, or save the bill without a vendor.";
  }
  if (message?.includes("matched to a shift payment")) {
    return "This bill is matched to a shift payment. Undo the match on the Paid-outs page first.";
  }
  if (message?.includes("Finance permission")) return "You do not have Finance permission.";
  const known = billErrorMessages.find((text) => message?.includes(text));
  if (known) return `${known}.`;
  return [...vendorErrorMessages, "deadlock detected"].some((text) => message?.includes(text))
    ? friendlyVendorError(message)
    : "The change could not be saved. Refresh and try again.";
}

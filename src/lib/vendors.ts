// Pure helpers for vendors on paid-outs. Safe for client components.

export const VENDOR_NAME_MAX = 120;
export const VENDOR_NOTE_MAX = 170;
export const PAID_OUT_REASON_MAX = 300;

/** All a cashier's browser gets: no phone, tax number or totals. */
export type VendorOption = {
  id: string;
  name: string;
  /** One of the vendors paid most recently, in order; null otherwise. */
  recentRank: number | null;
};

export type VendorChoice =
  | { type: "none" }
  | { type: "existing"; id: string; name: string }
  | { type: "new"; name: string };

export function cleanVendorName(name: string) {
  return name.replace(/\s+/g, " ").trim();
}

/** Matches public.vendor_name_key in the database, which has the final say. */
export function vendorNameKey(name: string) {
  return cleanVendorName(name).toLowerCase();
}

export function toVendorOptions(
  vendors: Array<{ id: string; name: string }>,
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
    .map(({ id, name }) => {
      const rank = recent.indexOf(id);
      return { id, name, recentRank: rank === -1 ? null : rank };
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
  const exact = vendors.find((vendor) => vendorNameKey(vendor.name) === key) ?? null;
  const matches = vendors.filter((vendor) => vendorNameKey(vendor.name).includes(key));
  const words = key.split(" ").filter((word) => word.length >= 3);
  const similar = exact ? [] : vendors.filter((vendor) =>
    !matches.includes(vendor) &&
    vendorNameKey(vendor.name).split(" ").some((word) =>
      word.length >= 3 && words.some((other) => word.startsWith(other) || other.startsWith(word))
    )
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

export type PaidOutPayee =
  | { type: "vendor"; vendorId: string | null; vendorName: string | null; note: string | null }
  | { type: "other"; reason: string }
  | { type: "invalid"; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  "Choose an active expense category"
];

export function friendlyVendorError(message?: string) {
  return vendorErrorMessages.find((known) => message?.includes(known))
    ?? "The vendor could not be saved. Refresh and try again.";
}

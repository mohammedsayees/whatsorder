"use client";

import { VendorPicker } from "@/components/admin/VendorPicker";
import { searchVendors, vendorNameKey, type VendorChoice, type VendorOption } from "@/lib/vendors";

/** Who a bill is from: a vendor, a new vendor, or just the name as text. */
export function BillVendorField({ vendors, choice, onChoose, nameOnBill, hideLabel }: {
  vendors: VendorOption[];
  choice: VendorChoice;
  onChoose: (choice: VendorChoice) => void;
  /** The name read from a scanned bill. */
  nameOnBill?: string | null;
  hideLabel?: boolean;
}) {
  const fromBill = choice.type === "existing" && nameOnBill
    && searchVendors(vendors, nameOnBill).exact?.id === choice.id;
  const { exact, similar, others, addName } = searchVendors(vendors, choice.type === "text" ? choice.name : "");
  const suggestions = choice.type === "text" && !exact ? [...others, ...similar].slice(0, 3) : [];
  const unchanged = choice.type === "text" && nameOnBill
    && vendorNameKey(choice.name) === vendorNameKey(nameOnBill);
  const button = "focus-ring break-words rounded-lg border px-3 py-2 text-left text-sm font-black";
  return (
    <div>
      <VendorPicker
        choice={choice}
        hideLabel={hideLabel}
        newVendorNote="New vendor. It’s added when you save the bill."
        onChoose={onChoose}
        textAllowed
        vendors={vendors}
      />
      {fromBill ? (
        <p className="mt-1 break-words text-xs font-bold text-leaf">✓ Found from the bill: “{nameOnBill}”</p>
      ) : null}
      {choice.type === "text" && !exact ? (
        <div className="mt-2 text-sm">
          <p className="text-xs text-stone-600">
            {unchanged && suggestions.length ? "This name isn’t on your vendor list. Is it one of these?" : "Not on your vendor list, so it’s saved without a vendor."}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {suggestions.map((vendor) => (
              <button
                className={`${button} border-stone-300 bg-white`}
                key={vendor.id}
                onClick={() => onChoose({ type: "existing", id: vendor.id, name: vendor.name })}
                type="button"
              >
                {vendor.name}
              </button>
            ))}
            {addName ? (
              <button
                className={`${button} border-leaf/40 bg-mint text-leaf`}
                onClick={() => onChoose({ type: "new", name: addName })}
                type="button"
              >
                + Add “{addName}” as a new vendor
              </button>
            ) : null}
          </div>
          {unchanged && suggestions.length ? (
            <p className="mt-2 text-xs text-stone-500">Leave it as it is to save the bill without a vendor.</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

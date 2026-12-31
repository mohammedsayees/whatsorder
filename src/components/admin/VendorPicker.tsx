"use client";

import { Search } from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";

import {
  PAID_OUT_REASON_MAX,
  searchVendors,
  SUPPLIER_NAME_MAX,
  VENDOR_NAME_MAX,
  VENDOR_NOTE_MAX,
  type VendorChoice,
  type VendorOption
} from "@/lib/vendors";

const field = "focus-ring mt-1 block w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 font-normal text-ink";

type Item = { key: string; group: string; label: string; choice: VendorChoice };

/** Searchable vendor list. The parent owns the choice; hidden inputs submit it. */
export function VendorPicker({
  vendors,
  choice,
  onChoose,
  newVendorNote = "New vendor. Saved with this paid-out.",
  textAllowed = false,
  hideLabel = false
}: {
  vendors: VendorOption[];
  choice: VendorChoice;
  onChoose: (choice: VendorChoice) => void;
  newVendorNote?: string;
  /** Bills: a typed name that isn't chosen is kept as text, posted as supplier_name. */
  textAllowed?: boolean;
  hideLabel?: boolean;
}) {
  const id = useId();
  const [typed, setQuery] = useState("");
  const query = choice.type === "text" ? choice.name : typed;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const result = searchVendors(vendors, query);
  const toItem = (group: string) => (vendor: VendorOption): Item => ({
    key: vendor.id,
    group,
    label: vendor.name,
    choice: { type: "existing", id: vendor.id, name: vendor.name }
  });
  const items: Item[] = [
    ...result.recent.map(toItem("Paid recently")),
    ...result.others.map(toItem(query.trim() ? "Vendors" : "All vendors")),
    ...result.similar.map(toItem(textAllowed ? "Is it this vendor?" : "Similar vendors")),
    ...(result.addName
      ? [{ key: "new", group: "", label: `+ Add “${result.addName}” as a new vendor`, choice: { type: "new", name: result.addName } as VendorChoice }]
      : []),
    ...(textAllowed && query.trim() && !result.exact
      ? [{ key: "text", group: "", label: "Save without a vendor", choice: { type: "text", name: query.trim() } as VendorChoice }]
      : [])
  ];

  const choose = (next: VendorChoice) => {
    onChoose(next);
    setQuery("");
    setOpen(false);
    setActive(-1);
  };

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      if (!items.length) return;
      const next = event.key === "ArrowDown"
        ? (active + 1) % items.length
        : (active <= 0 ? items.length : active) - 1;
      setActive(next);
      document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && open) {
      // Never submit a half-typed vendor.
      event.preventDefault();
      const item = items[active];
      if (item) choose(item.choice);
      else if (result.exact) choose(toItem("")(result.exact).choice);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        setOpen(false);
        if (result.exact) choose(toItem("")(result.exact).choice);
      }}
    >
      <label className={hideLabel ? "sr-only" : "text-sm font-bold text-stone-700"} htmlFor={id}>Vendor</label>
      <input name="vendor_id" type="hidden" value={choice.type === "existing" ? choice.id : ""} />
      <input name="vendor_name" type="hidden" value={choice.type === "new" ? choice.name : ""} />
      {textAllowed ? <input name="supplier_name" type="hidden" value={choice.type === "text" ? choice.name.trim() : ""} /> : null}
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-500" size={17} />
        <input
          aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined}
          aria-autocomplete="list"
          aria-controls={`${id}-list`}
          aria-expanded={open}
          autoComplete="off"
          className={`${field} pl-10`}
          id={id}
          maxLength={textAllowed ? SUPPLIER_NAME_MAX : VENDOR_NAME_MAX}
          onChange={(event) => {
            const value = event.target.value;
            setQuery(value);
            setOpen(true);
            setActive(-1);
            if (textAllowed && value.trim()) onChoose({ type: "text", name: value });
            else if (choice.type !== "none") onChoose({ type: "none" });
          }}
          onClick={() => setOpen(true)}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="Search vendors"
          role="combobox"
          value={choice.type === "none" ? query : choice.name}
        />
        {open ? (
          <ul
            aria-label="Vendors"
            // Floats over the page: in the page flow, closing it moved the buttons
            // below while they were being tapped, and the tap missed.
            className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-lg border border-stone-200 bg-white text-sm shadow-soft"
            id={`${id}-list`}
            role="listbox"
          >
            {items.length === 0 ? (
              <li className="px-3 py-3 text-stone-500" role="presentation">No vendors yet. Type a name to add one.</li>
            ) : null}
            {items.map((item, index) => (
              <li key={`${item.group}-${item.key}`} role="presentation">
                {item.group && item.group !== items[index - 1]?.group ? (
                  <p className="bg-stone-50 px-3 py-2 text-xs font-bold text-stone-500">{item.group}</p>
                ) : null}
                <div
                  aria-selected={index === active}
                  className={`cursor-pointer break-words border-t border-stone-100 px-3 py-3 ${
                    item.choice.type === "new" ? "bg-mint font-black text-leaf" : "font-bold text-ink"
                  } ${index === active ? "outline outline-2 -outline-offset-2 outline-leaf" : "hover:bg-stone-50"}`}
                  id={`${id}-${index}`}
                  onClick={() => choose(item.choice)}
                  // Keep focus in the search box, so blur doesn't close the list first.
                  onMouseDown={(event) => event.preventDefault()}
                  role="option"
                >
                  {item.label}
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {choice.type === "new" ? (
        <p className="mt-1 text-xs font-bold text-leaf">{newVendorNote}</p>
      ) : null}
    </div>
  );
}

export type PayeeValues = {
  payee: "vendor" | "other";
  choice: VendorChoice;
  note: string;
  reason: string;
};

export const emptyPayee: PayeeValues = {
  payee: "vendor",
  choice: { type: "none" },
  note: "",
  reason: ""
};

/** "Paid to: Vendor | Other" and the fields of the chosen side. */
export function PayeeFields({
  vendors,
  values,
  onChange,
  withNote = true,
  otherNeedsReason = true,
  otherHelp,
  reasonPlaceholder = "e.g. petrol, parking"
}: {
  vendors: VendorOption[];
  values: PayeeValues;
  onChange: (values: PayeeValues) => void;
  withNote?: boolean;
  otherNeedsReason?: boolean;
  otherHelp: string;
  reasonPlaceholder?: string;
}) {
  const radioName = useId();
  return (
    <>
      <input name="payee" type="hidden" value={values.payee} />
      <fieldset>
        <legend className="text-sm font-bold text-stone-700">Paid to</legend>
        <div className="mt-1 grid grid-cols-2 rounded-lg border border-stone-200 bg-stone-50 p-1 text-center text-sm font-black">
          {(["vendor", "other"] as const).map((payee) => (
            <label
              className={`cursor-pointer rounded-md py-2 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-leaf ${
                values.payee === payee ? "bg-ink text-white" : "text-stone-600"
              }`}
              key={payee}
            >
              <input
                checked={values.payee === payee}
                className="sr-only"
                name={radioName}
                onChange={() => onChange({ ...values, payee })}
                type="radio"
              />
              {payee === "vendor" ? "Vendor" : "Other"}
            </label>
          ))}
        </div>
      </fieldset>
      {values.payee === "vendor" ? (
        <>
          <VendorPicker choice={values.choice} onChoose={(choice) => onChange({ ...values, choice })} vendors={vendors} />
          {withNote ? (
            <label className="block text-sm font-bold text-stone-700">
              Note (optional)
              <input
                className={field}
                maxLength={VENDOR_NOTE_MAX}
                name="vendor_note"
                onChange={(event) => onChange({ ...values, note: event.target.value })}
                placeholder="e.g. invoice 1043"
                value={values.note}
              />
            </label>
          ) : null}
        </>
      ) : (
        <div>
          {otherNeedsReason ? (
            <label className="block text-sm font-bold text-stone-700">
              Reason
              <input
                className={field}
                maxLength={PAID_OUT_REASON_MAX}
                name="reason"
                onChange={(event) => onChange({ ...values, reason: event.target.value })}
                placeholder={reasonPlaceholder}
                required
                value={values.reason}
              />
            </label>
          ) : null}
          <p className="mt-1 text-xs text-stone-500">{otherHelp}</p>
        </div>
      )}
    </>
  );
}

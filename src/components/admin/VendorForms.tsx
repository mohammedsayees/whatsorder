"use client";

import { useState } from "react";

import {
  saveVendorAction,
  setVendorStatusAction,
  type VendorActionState
} from "@/app/admin/shifts/vendors/actions";
import { useStickyFormAction } from "@/components/admin/useStickyFormAction";
import { VENDOR_NAME_MAX } from "@/lib/vendors";

const initialState: VendorActionState = {};
const field = "focus-ring mt-1 block w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 font-normal";
const label = "block text-sm font-bold text-stone-700";

export type VendorFormValues = {
  id: string;
  name: string;
  phone: string | null;
  tax_number: string | null;
  notes: string | null;
  default_category_id: string | null;
};

/** Add (no vendor) or edit a vendor, behind a button. */
export function VendorDetailsForm({
  vendor,
  categories
}: {
  vendor?: VendorFormValues;
  /** Null hides the category: the person has no Finance access. */
  categories: Array<{ id: string; name: string }> | null;
}) {
  const empty = {
    name: vendor?.name ?? "",
    phone: vendor?.phone ?? "",
    tax_number: vendor?.tax_number ?? "",
    notes: vendor?.notes ?? "",
    default_category_id: vendor?.default_category_id ?? ""
  };
  const [state, onSubmit, pending] = useStickyFormAction(saveVendorAction, initialState);
  // Controlled, so a refused save (e.g. a duplicate name) keeps what was typed.
  const [values, setValues] = useState(empty);
  const [open, setOpen] = useState(false);
  const [handledState, setHandledState] = useState(state);
  if (state !== handledState) {
    setHandledState(state);
    if (state.success) {
      setOpen(false);
      if (!vendor) setValues(empty);
    }
  }
  const set = (key: keyof typeof values) =>
    (event: { target: { value: string } }) => setValues({ ...values, [key]: event.target.value });

  return (
    <div className={open ? "w-full" : ""}>
      <button
        aria-expanded={open}
        className={`focus-ring rounded-lg px-3 py-2 text-sm font-black ${
          vendor ? "border border-stone-300 bg-white" : "bg-ink text-white"
        }`}
        onClick={() => setOpen(!open)}
        type="button"
      >
        {open ? "Cancel" : vendor ? "Edit" : "Add vendor"}
      </button>
      {!open && state.success ? (
        <span className="ml-3 text-sm font-bold text-emerald-800" role="status">{state.success}</span>
      ) : null}
      {open ? (
        <form onSubmit={onSubmit} className="mt-3 grid gap-3 rounded-lg border border-stone-200 bg-stone-50 p-4 sm:grid-cols-2">
          <input name="vendor_id" type="hidden" value={vendor?.id ?? ""} />
          <label className={label}>Name
            <input className={field} maxLength={VENDOR_NAME_MAX} name="name" onChange={set("name")} required value={values.name} />
          </label>
          <label className={label}>Phone (optional)
            <input className={field} maxLength={40} name="phone" onChange={set("phone")} type="tel" value={values.phone} />
          </label>
          <label className={label}>Tax number, e.g. TRN (optional)
            <input className={field} maxLength={40} name="tax_number" onChange={set("tax_number")} value={values.tax_number} />
          </label>
          {categories ? (
            <label className={label}>Usual expense category (optional)
              <select className={field} name="default_category_id" onChange={set("default_category_id")} value={values.default_category_id}>
                <option value="">None</option>
                {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
            </label>
          ) : null}
          <label className={`${label} sm:col-span-2`}>Notes (optional)
            <textarea className={field} maxLength={500} name="notes" onChange={set("notes")} rows={2} value={values.notes} />
          </label>
          {state.error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700 sm:col-span-2" role="alert">{state.error}</p> : null}
          <button className="focus-ring justify-self-start rounded-lg bg-leaf px-4 py-2.5 text-sm font-black text-white disabled:opacity-60" disabled={pending} type="submit">
            {pending ? "Saving…" : "Save vendor"}
          </button>
        </form>
      ) : null}
    </div>
  );
}

const statusLabels = { confirm: "Confirm", deactivate: "Deactivate", reactivate: "Reactivate" } as const;

export function VendorStatusButton({ vendorId, vendorName, status }: {
  vendorId: string;
  vendorName: string;
  status: keyof typeof statusLabels;
}) {
  const [state, onSubmit, pending] = useStickyFormAction(setVendorStatusAction, initialState);
  return (
    <form onSubmit={onSubmit}>
      <input name="vendor_id" type="hidden" value={vendorId} />
      <input name="status" type="hidden" value={status} />
      <button
        aria-label={`${statusLabels[status]} ${vendorName}`}
        className={`focus-ring rounded-lg px-3 py-2 text-sm font-black disabled:opacity-60 ${
          status === "confirm" ? "bg-leaf text-white" : "border border-stone-300 bg-white"
        }`}
        disabled={pending}
        type="submit"
      >
        {statusLabels[status]}
      </button>
      {state.error ? <p className="mt-1 text-xs font-bold text-rose-700" role="alert">{state.error}</p> : null}
    </form>
  );
}

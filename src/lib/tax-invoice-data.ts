import "server-only";

import { getSupabaseAdmin } from "@/lib/supabase";
import {
  isValidTrn,
  normalizeTrn,
  parseIssuedTaxInvoice,
  parseTaxDocument,
  type IssuedTaxInvoice,
  type TaxDocument
} from "@/lib/tax-invoice";

export type RestaurantTaxSettings = {
  vat_registered: boolean;
  trn: string | null;
  legal_name: string | null;
  tax_address: string | null;
};

export const EMPTY_TAX_SETTINGS: RestaurantTaxSettings = {
  vat_registered: false,
  trn: null,
  legal_name: null,
  tax_address: null
};

type Actor = { restaurantId: string; userId: string; role: string };

/**
 * Issue the order's tax invoice (first print) or return the existing one
 * (reprint). Null when the restaurant is not VAT-registered, the order is
 * cancelled or free: the receipt then prints as a plain order receipt.
 * Tenant-scoped: the RPC only finds orders of actor.restaurantId.
 */
export async function issueOrderTaxInvoice(actor: Actor, orderId: string): Promise<IssuedTaxInvoice | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    throw new Error("Tax invoicing is unavailable.");
  }
  const { data, error } = await supabase.rpc("issue_order_tax_invoice", {
    target_restaurant_id: actor.restaurantId,
    target_order_id: orderId,
    event_actor_user_id: actor.userId,
    event_actor_role: actor.role
  });
  if (error) {
    throw new Error(error.message);
  }
  return data ? parseIssuedTaxInvoice(data) : null;
}

/** Every tax invoice and credit note for one order, oldest first. */
export async function listOrderTaxDocuments(restaurantId: string, orderId: string): Promise<TaxDocument[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return [];
  }
  const { data, error } = await supabase
    .from("tax_documents")
    .select("*")
    .eq("restaurant_id", restaurantId)
    .eq("order_id", orderId)
    .order("issued_at", { ascending: true });
  if (error) {
    throw new Error("Tax documents could not be loaded.");
  }
  return (data ?? []).map(parseTaxDocument).filter((document): document is TaxDocument => document !== null);
}

export async function getRestaurantTaxSettings(restaurantId: string): Promise<RestaurantTaxSettings> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return EMPTY_TAX_SETTINGS;
  }
  const { data } = await supabase
    .from("restaurant_tax_settings")
    .select("vat_registered, trn, legal_name, tax_address")
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  return data ? (data as RestaurantTaxSettings) : EMPTY_TAX_SETTINGS;
}

export type TaxSettingsInput = {
  vatRegistered: boolean;
  trn: string;
  legalName: string;
  taxAddress: string;
};

/** Validation shared by the settings action and its tests. */
export function validateTaxSettings(input: TaxSettingsInput): { ok: true; value: RestaurantTaxSettings } | { ok: false; error: string } {
  const trn = normalizeTrn(input.trn.trim());
  const legalName = input.legalName.trim().slice(0, 200);
  const taxAddress = input.taxAddress.trim().slice(0, 300);
  if (trn && !isValidTrn(trn)) {
    return { ok: false, error: "The TRN must be 15 digits." };
  }
  if (input.vatRegistered && (!trn || !legalName || !taxAddress)) {
    return { ok: false, error: "Enter the TRN, legal name and registered address to turn on tax invoices." };
  }
  return {
    ok: true,
    value: {
      vat_registered: input.vatRegistered,
      trn: trn || null,
      legal_name: legalName || null,
      tax_address: taxAddress || null
    }
  };
}

export async function saveRestaurantTaxSettings(
  actor: Actor,
  settings: RestaurantTaxSettings
): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    throw new Error("Settings could not be saved.");
  }
  const { error } = await supabase.from("restaurant_tax_settings").upsert(
    {
      restaurant_id: actor.restaurantId,
      ...settings,
      updated_by_user_id: actor.userId,
      updated_at: new Date().toISOString()
    },
    { onConflict: "restaurant_id" }
  );
  if (error) {
    throw new Error("VAT settings could not be saved. Please try again.");
  }
}

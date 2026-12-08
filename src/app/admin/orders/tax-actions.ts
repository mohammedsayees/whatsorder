"use server";

import { requireRestaurantAdmin } from "@/lib/super-admin-auth";
import { issueOrderTaxInvoice, listOrderTaxDocuments } from "@/lib/tax-invoice-data";
import type { IssuedTaxInvoice, TaxDocument } from "@/lib/tax-invoice";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Called just before a customer receipt prints. For VAT-registered UAE
 * restaurants this issues the order's tax invoice (or returns it again on a
 * reprint); otherwise invoice is null and a plain receipt prints.
 */
export async function issueTaxInvoiceForReceiptAction(
  orderId: string
): Promise<{ ok: true; invoice: IssuedTaxInvoice | null } | { ok: false; error: string }> {
  const session = await requireRestaurantAdmin();
  if (!UUID_PATTERN.test(orderId)) {
    return { ok: false, error: "Order not found." };
  }
  try {
    const invoice = await issueOrderTaxInvoice(
      { restaurantId: session.restaurantId, userId: session.userId, role: session.role },
      orderId
    );
    return { ok: true, invoice };
  } catch (error) {
    console.error("WhatsOrder tax invoice issue failed", {
      orderId,
      restaurantId: session.restaurantId,
      message: error instanceof Error ? error.message : String(error)
    });
    return { ok: false, error: "The tax invoice could not be issued. A plain receipt was printed; reprint when online." };
  }
}

export async function listOrderTaxDocumentsAction(
  orderId: string
): Promise<{ ok: true; documents: TaxDocument[] } | { ok: false; error: string }> {
  const session = await requireRestaurantAdmin();
  if (!UUID_PATTERN.test(orderId)) {
    return { ok: false, error: "Order not found." };
  }
  try {
    return { ok: true, documents: await listOrderTaxDocuments(session.restaurantId, orderId) };
  } catch {
    return { ok: false, error: "Tax documents could not be loaded." };
  }
}

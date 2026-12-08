// UAE VAT tax documents (simplified tax invoices and tax credit notes) for
// restaurant sales. Pure and client-safe: types, parsing of the rows the
// database issues (supabase/migrations/20270105090000_vat_tax_invoices.sql)
// and the VAT arithmetic, which mirrors the SQL exactly.
//
// Menu prices in the UAE include VAT, so VAT is carved out of the
// VAT-inclusive total: VAT = total x 5/105, rounded to fils.

import type { CartLine } from "@/lib/types";

export const UAE_VAT_RATE = 0.05;

export type TaxDocumentType = "invoice" | "credit_note";

/** Snapshot of the order taken when the invoice was issued. */
export type TaxInvoiceLines = {
  items: CartLine[];
  subtotal: number;
  discount_amount: number;
  discount_reason: string | null;
  promo_code: string | null;
  loyalty_discount: number;
  delivery_fee: number;
  total: number;
};

export type TaxDocument = {
  id: string;
  order_id: string;
  doc_type: TaxDocumentType;
  doc_label: string;
  related_invoice_id: string | null;
  issued_at: string;
  supply_date: string;
  gross_amount: number;
  vat_amount: number;
  taxable_amount: number;
  seller_name: string;
  seller_trn: string;
  seller_address: string;
  reason: string | null;
  /** Invoices: the order snapshot. Credit notes: the invoice they correct. */
  invoice_lines: TaxInvoiceLines | null;
  credited_invoice_label: string | null;
  credited_invoice_issued_at: string | null;
};

/** An invoice as returned by issue_order_tax_invoice(). */
export type IssuedTaxInvoice = TaxDocument & { newly_issued: boolean };

export function roundFils(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

/** VAT and the amount excluding VAT, from a VAT-inclusive amount. */
export function vatFromGross(gross: number): { vat: number; taxable: number } {
  const total = roundFils(gross);
  const vat = roundFils((total * 5) / 105);
  return { vat, taxable: roundFils(total - vat) };
}

/** UAE Tax Registration Number: 15 digits. Spaces and dashes are ignored. */
export function normalizeTrn(value: string): string {
  return value.replace(/[\s-]/g, "");
}

export function isValidTrn(value: string): boolean {
  return /^[0-9]{15}$/.test(normalizeTrn(value));
}

/** Always two decimals on tax documents ("AED 21.00"), whatever the menu shows. */
export function formatTaxMoney(amount: number): string {
  return `AED ${roundFils(amount).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

const asNumber = (value: unknown): number => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const asString = (value: unknown): string | null =>
  typeof value === "string" && value.length > 0 ? value : null;

function parseInvoiceLines(value: unknown): TaxInvoiceLines | null {
  if (!value || typeof value !== "object" || !("items" in value)) {
    return null;
  }
  const lines = value as Record<string, unknown>;
  const items = Array.isArray(lines.items)
    ? (lines.items as CartLine[]).map((item) => ({
        ...item,
        price: asNumber(item.price),
        quantity: asNumber(item.quantity)
      }))
    : [];
  return {
    items,
    subtotal: asNumber(lines.subtotal),
    discount_amount: asNumber(lines.discount_amount),
    discount_reason: asString(lines.discount_reason),
    promo_code: asString(lines.promo_code),
    loyalty_discount: asNumber(lines.loyalty_discount),
    delivery_fee: asNumber(lines.delivery_fee),
    total: asNumber(lines.total)
  };
}

/** Parse a tax_documents row (numerics may arrive as strings). */
export function parseTaxDocument(row: unknown): TaxDocument | null {
  if (!row || typeof row !== "object") {
    return null;
  }
  const record = row as Record<string, unknown>;
  const docType = record.doc_type;
  if ((docType !== "invoice" && docType !== "credit_note") || typeof record.id !== "string") {
    return null;
  }
  const lines = record.lines && typeof record.lines === "object" ? (record.lines as Record<string, unknown>) : {};
  return {
    id: record.id,
    order_id: String(record.order_id ?? ""),
    doc_type: docType,
    doc_label: String(record.doc_label ?? ""),
    related_invoice_id: asString(record.related_invoice_id),
    issued_at: String(record.issued_at ?? ""),
    supply_date: String(record.supply_date ?? record.issued_at ?? ""),
    gross_amount: asNumber(record.gross_amount),
    vat_amount: asNumber(record.vat_amount),
    taxable_amount: asNumber(record.taxable_amount),
    seller_name: String(record.seller_name ?? ""),
    seller_trn: String(record.seller_trn ?? ""),
    seller_address: String(record.seller_address ?? ""),
    reason: asString(record.reason),
    invoice_lines: docType === "invoice" ? parseInvoiceLines(lines) : null,
    credited_invoice_label: docType === "credit_note" ? asString(lines.invoice_label) : null,
    credited_invoice_issued_at: docType === "credit_note" ? asString(lines.invoice_issued_at) : null
  };
}

export function parseIssuedTaxInvoice(row: unknown): IssuedTaxInvoice | null {
  const document = parseTaxDocument(row);
  if (!document || document.doc_type !== "invoice") {
    return null;
  }
  return { ...document, newly_issued: (row as { newly_issued?: unknown }).newly_issued === true };
}

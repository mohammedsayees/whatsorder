import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderOrderTickets, renderTaxCreditNote } from "@/lib/order-print";
import { staffPayloadToPrintableOrder, type StaffOrderPayload } from "@/lib/staff-order-payload";
import {
  formatTaxMoney,
  isValidTrn,
  normalizeTrn,
  parseIssuedTaxInvoice,
  parseTaxDocument,
  vatFromGross
} from "@/lib/tax-invoice";

describe("vatFromGross", () => {
  it("carves 5% VAT out of VAT-inclusive totals, matching the SQL", () => {
    expect(vatFromGross(21)).toEqual({ vat: 1, taxable: 20 });
    expect(vatFromGross(30)).toEqual({ vat: 1.43, taxable: 28.57 });
    expect(vatFromGross(10.5)).toEqual({ vat: 0.5, taxable: 10 });
    expect(vatFromGross(0.01)).toEqual({ vat: 0, taxable: 0.01 });
  });

  it("always adds back up to the total", () => {
    for (let fils = 1; fils <= 50_000; fils += 37) {
      const gross = fils / 100;
      const { vat, taxable } = vatFromGross(gross);
      expect(Math.round((vat + taxable) * 100)).toBe(fils);
    }
  });
});

describe("TRN", () => {
  it("accepts 15 digits, ignoring spaces and dashes", () => {
    expect(isValidTrn("100123456700003")).toBe(true);
    expect(isValidTrn("100-1234-5670-0003")).toBe(true);
    expect(normalizeTrn("100 1234 5670 0003")).toBe("100123456700003");
  });

  it("rejects anything else", () => {
    for (const bad of ["", "10012345670000", "1001234567000034", "10012345670000A"]) {
      expect(isValidTrn(bad)).toBe(false);
    }
  });
});

describe("formatTaxMoney", () => {
  it("always shows two decimals", () => {
    expect(formatTaxMoney(21)).toBe("AED 21.00");
    expect(formatTaxMoney(1234.5)).toBe("AED 1,234.50");
  });
});

const invoiceRow = {
  id: "d0000000-0000-4000-8000-000000000001",
  order_id: "43000000-0000-4000-8000-000000000001",
  doc_type: "invoice",
  doc_number: 1,
  doc_label: "INV-000001",
  related_invoice_id: null,
  issued_at: "2026-12-08T10:00:00Z",
  supply_date: "2026-12-08T09:55:00Z",
  gross_amount: "21.00",
  vat_amount: "1.00",
  taxable_amount: "20.00",
  seller_name: "Chai Xpress Trading LLC",
  seller_trn: "100123456700003",
  seller_address: "Shop 4, Al Quoz, Dubai",
  reason: null,
  lines: {
    items: [{ item_id: "tea", name: "Karak <Chai>", price: "10.5", quantity: 2 }],
    subtotal: "21.00",
    discount_amount: 0,
    discount_reason: null,
    promo_code: null,
    loyalty_discount: 0,
    delivery_fee: 0,
    total: "21.00"
  },
  newly_issued: true
};

const creditRow = {
  ...invoiceRow,
  id: "d0000000-0000-4000-8000-000000000002",
  doc_type: "credit_note",
  doc_label: "CN-000001",
  related_invoice_id: invoiceRow.id,
  issued_at: "2026-12-08T11:00:00Z",
  gross_amount: "10.50",
  vat_amount: "0.50",
  taxable_amount: "10.00",
  reason: "Order cancelled",
  lines: { invoice_label: "INV-000001", invoice_issued_at: "2026-12-08T10:00:00Z" }
};

describe("parseTaxDocument", () => {
  it("parses invoices with numeric strings", () => {
    const invoice = parseIssuedTaxInvoice(invoiceRow);
    expect(invoice?.gross_amount).toBe(21);
    expect(invoice?.invoice_lines?.items[0]?.price).toBe(10.5);
    expect(invoice?.newly_issued).toBe(true);
  });

  it("parses credit notes with their invoice reference", () => {
    const credit = parseTaxDocument(creditRow);
    expect(credit?.doc_type).toBe("credit_note");
    expect(credit?.credited_invoice_label).toBe("INV-000001");
    expect(credit?.invoice_lines).toBeNull();
    expect(parseIssuedTaxInvoice(creditRow)).toBeNull();
  });

  it("rejects junk", () => {
    expect(parseTaxDocument(null)).toBeNull();
    expect(parseTaxDocument({ id: "x", doc_type: "receipt" })).toBeNull();
  });
});

const order = staffPayloadToPrintableOrder({
  clientOrderId: "43000000-0000-4000-8000-000000000001",
  restaurantId: "23000000-0000-0000-0000-000000000001",
  punchedAt: "2026-12-08T09:55:00.000Z",
  action: "paid_cash",
  fulfilmentType: "takeaway",
  items: [{ item_id: "tea", name: "Karak <Chai>", price: 10.5, quantity: 2 }],
  tableNumber: "",
  deliveryArea: "",
  deliveryAddress: "",
  deliveryLandmark: "",
  carPlateNumber: "",
  carDescription: "",
  customerName: "Sara",
  customerPhone: "",
  notes: ""
} as StaffOrderPayload);
const restaurant = {
  name: "Chai Xpress",
  whatsapp_number: "971500000000",
  address: null,
  time_zone: "Asia/Dubai"
} as never;

describe("tax invoice receipt", () => {
  it("prints the FTA simplified tax invoice fields", () => {
    const html = renderOrderTickets({
      order,
      restaurant,
      kinds: ["receipt"],
      reprint: { kot: false, receipt: false },
      taxInvoice: parseIssuedTaxInvoice(invoiceRow)
    });
    expect(html).toContain("TAX INVOICE");
    expect(html).toContain("Invoice No: INV-000001");
    expect(html).toContain("TRN: 100123456700003");
    expect(html).toContain("Chai Xpress Trading LLC");
    expect(html).toContain("Shop 4, Al Quoz, Dubai");
    expect(html).toContain("Total incl. VAT");
    expect(html).toContain("AED 21.00");
    expect(html).toContain("Amount excl. VAT");
    expect(html).toContain("AED 20.00");
    expect(html).toContain("VAT 5%");
    expect(html).toContain("AED 1.00");
    expect(html).toContain("Prices include VAT at 5%.");
    expect(html).not.toContain("not a tax invoice");
    expect(html).not.toContain("COPY");
    expect(html).toContain("Karak &lt;Chai&gt;");
  });

  it("marks reprints as COPY with the same number", () => {
    const html = renderOrderTickets({
      order,
      restaurant,
      kinds: ["receipt"],
      reprint: { kot: false, receipt: true },
      taxInvoice: parseIssuedTaxInvoice({ ...invoiceRow, newly_issued: false })
    });
    expect(html).toContain("*** COPY ***");
    expect(html).toContain("Invoice No: INV-000001");
  });

  it("keeps the plain receipt (not a tax invoice) without one", () => {
    const html = renderOrderTickets({ order, restaurant, kinds: ["receipt"], reprint: { kot: false, receipt: false } });
    expect(html).toContain("ORDER RECEIPT");
    expect(html).toContain("This is an order receipt, not a tax invoice.");
    expect(html).not.toContain("TRN");
  });

  it("never puts the invoice on the kitchen copy", () => {
    const html = renderOrderTickets({
      order,
      restaurant,
      kinds: ["kot"],
      reprint: { kot: false, receipt: false },
      taxInvoice: parseIssuedTaxInvoice(invoiceRow)
    });
    expect(html).not.toContain("TAX INVOICE");
  });
});

describe("tax credit note", () => {
  it("prints the credit note with its invoice reference and VAT", () => {
    const creditNote = parseTaxDocument(creditRow);
    if (!creditNote) throw new Error("parse failed");
    const html = renderTaxCreditNote({ creditNote, order, restaurant });
    expect(html).toContain("TAX CREDIT NOTE");
    expect(html).toContain("Credit Note No: CN-000001");
    expect(html).toContain("Against invoice: INV-000001");
    expect(html).toContain("TRN: 100123456700003");
    expect(html).toContain("Reason: Order cancelled");
    expect(html).toContain("AED 10.50");
    expect(html).toContain("AED 0.50");
  });
});

describe("VAT migration", () => {
  const sql = readFileSync(
    new URL("../../supabase/migrations/20270105090000_vat_tax_invoices.sql", import.meta.url),
    "utf8"
  );

  it("uses 5/105 VAT and gapless locked numbering", () => {
    expect(sql).toContain("round(total * 5 / 105, 2)");
    expect(sql).toContain("on conflict (restaurant_id, doc_type)");
    expect(sql).toContain("do update set last_number = seq.last_number + 1");
  });

  it("keeps documents immutable and writes service-role only", () => {
    expect(sql).toContain("before update or delete on public.tax_documents");
    expect(sql).toContain("whatsorder.purging_restaurant_id");
    expect(sql).toMatch(/grant execute on function public\.issue_order_tax_invoice\([^)]*\) to service_role;/);
    expect(sql).not.toMatch(/grant execute on function public\.issue_order_tax_invoice\([^)]*\) to (anon|authenticated)/);
    expect(sql).not.toMatch(/for (insert|update|delete|all) to (anon|authenticated)/i);
  });

  it("issues credit notes from an orders trigger on cancel or a lower total", () => {
    expect(sql).toContain("after update of status, total on public.orders");
    expect(sql).toContain("'Order cancelled'");
    expect(sql).toContain("'Items removed from the order'");
  });
});

describe("validateTaxSettings", async () => {
  const { validateTaxSettings } = await import("@/lib/tax-invoice-data");

  it("requires TRN, legal name and address to turn on", () => {
    expect(validateTaxSettings({ vatRegistered: true, trn: "", legalName: "X LLC", taxAddress: "Dubai" }).ok).toBe(false);
    expect(validateTaxSettings({ vatRegistered: true, trn: "100123456700003", legalName: "", taxAddress: "Dubai" }).ok).toBe(false);
    expect(validateTaxSettings({ vatRegistered: true, trn: "100123456700003", legalName: "X", taxAddress: " " }).ok).toBe(false);
  });

  it("rejects a malformed TRN even when switched off", () => {
    expect(validateTaxSettings({ vatRegistered: false, trn: "12345", legalName: "", taxAddress: "" })).toEqual({
      ok: false,
      error: "The TRN must be 15 digits."
    });
  });

  it("normalises and trims valid input", () => {
    expect(
      validateTaxSettings({ vatRegistered: true, trn: " 100-1234-5670-0003 ", legalName: " X LLC ", taxAddress: " Dubai " })
    ).toEqual({
      ok: true,
      value: { vat_registered: true, trn: "100123456700003", legal_name: "X LLC", tax_address: "Dubai" }
    });
  });

  it("allows switching off with empty fields", () => {
    expect(validateTaxSettings({ vatRegistered: false, trn: "", legalName: "", taxAddress: "" })).toEqual({
      ok: true,
      value: { vat_registered: false, trn: null, legal_name: null, tax_address: null }
    });
  });
});

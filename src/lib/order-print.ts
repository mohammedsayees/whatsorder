import { cartLineKey } from "@/lib/cart-line";
import { orderDiscountLabel } from "@/lib/order-discount";
import type { CartLine, Order, Restaurant } from "@/lib/types";
import { formatCurrency } from "@/lib/currency";
import { formatTaxMoney, type IssuedTaxInvoice, type TaxDocument } from "@/lib/tax-invoice";

// Shared 80mm thermal-ticket renderer for KOT (kitchen copy) and customer
// receipts. Kept DOM-free so it can be reused by the orders list, the staff
// punch screen, and the offline queue, and unit-tested directly. The actual
// printing (hidden iframe) lives in "@/lib/print-ticket".

export type PrintKind = "kot" | "receipt";

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatOrderDate(value: string, restaurant: Restaurant) {
  return new Intl.DateTimeFormat(restaurant.locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: restaurant.time_zone
  }).format(new Date(value));
}

export function orderReference(orderId: string) {
  return orderId.slice(-8).toUpperCase();
}

function fulfilmentLabel(order: Order) {
  if (order.fulfilment_type === "car_pickup") {
    return "Bring to My Car";
  }

  if (order.fulfilment_type === "dine_in") {
    return "Dine In";
  }

  if (order.fulfilment_type === "takeaway") {
    return "Takeaway";
  }

  return "Delivery";
}

function fulfilmentDetails(order: Order, includeDeliveryAddress: boolean) {
  if (order.fulfilment_type === "car_pickup") {
    return `
      <div class="important">Plate: ${escapeHtml(order.car_plate_number || "Not provided")}</div>
      ${order.car_description ? `<div>Car: ${escapeHtml(order.car_description)}</div>` : ""}
    `;
  }

  if (order.fulfilment_type === "dine_in") {
    return `<div class="important">Table: ${escapeHtml(order.table_number || "Not provided")}</div>`;
  }

  if (order.fulfilment_type === "delivery" && includeDeliveryAddress) {
    return `
      ${order.delivery_area ? `<div>Area: ${escapeHtml(order.delivery_area)}</div>` : ""}
      ${order.delivery_address ? `<div>Address: ${escapeHtml(order.delivery_address)}</div>` : ""}
      ${order.delivery_landmark ? `<div>Landmark: ${escapeHtml(order.delivery_landmark)}</div>` : ""}
    `;
  }

  return "";
}

function ticketHeader(
  restaurant: Restaurant,
  order: Order,
  title: string,
  reprint: boolean
) {
  return `
    <header>
      <h1>${escapeHtml(restaurant.name)}</h1>
      <div class="ticket-title">${escapeHtml(title)}</div>
      ${reprint ? '<div class="reprint">*** REPRINT ***</div>' : ""}
      <div>Order #${escapeHtml(orderReference(order.id))}</div>
      <div>${escapeHtml(formatOrderDate(order.created_at, restaurant))}</div>
      <div class="status">${escapeHtml(order.status)} · ${escapeHtml(fulfilmentLabel(order))}</div>
    </header>
  `;
}

/**
 * Customer-facing bill lines: identical lines are shown once with their
 * quantities summed, so "2 Karak" plus a later added "1 Karak" prints as
 * "3 Karak". Lines merge only when item, offer, options, name and unit price
 * all match, so a re-priced or differently configured line stays separate and
 * every line amount still equals what was charged. Display only: the stored
 * order and the kitchen ticket keep the lines as punched.
 */
export function groupBillLines(items: CartLine[]): CartLine[] {
  const grouped = new Map<string, CartLine>();
  for (const item of items) {
    const key = [cartLineKey(item), item.name, Math.round(Number(item.price) * 100)].join("|");
    const existing = grouped.get(key);
    if (existing) {
      existing.quantity = Number(existing.quantity) + Number(item.quantity);
    } else {
      grouped.set(key, { ...item, quantity: Number(item.quantity) });
    }
  }
  return [...grouped.values()];
}

function itemsTable(restaurant: Restaurant, order: Order, includePrices: boolean) {
  // Prices mean a customer bill; the kitchen copy lists lines as punched.
  const rows = (includePrices ? groupBillLines(order.items) : order.items)
    .map(
      (item) => `
        <tr>
          <td class="quantity">${escapeHtml(item.quantity)}×</td>
          <td>
            ${escapeHtml(item.name)}
            ${(item.options ?? [])
              .map(
                (option) =>
                  `<div class="option-line">+ ${escapeHtml(option.name)}</div>`
              )
              .join("")}
          </td>
          ${
            includePrices
              ? `<td class="money">${escapeHtml(formatCurrency(item.price * item.quantity, restaurant))}</td>`
              : ""
          }
        </tr>
      `
    )
    .join("");

  return `
    <table>
      <thead>
        <tr>
          <th>Qty</th>
          <th>Item</th>
          ${includePrices ? '<th class="money">Amount</th>' : ""}
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

function kotTicket(restaurant: Restaurant, order: Order, reprint: boolean) {
  return `
    <section class="ticket">
      ${ticketHeader(restaurant, order, "KOT / KITCHEN COPY", reprint)}
      <div class="section">
        ${fulfilmentDetails(order, false)}
        ${order.customer_name ? `<div>Customer: ${escapeHtml(order.customer_name)}</div>` : ""}
      </div>
      ${itemsTable(restaurant, order, false)}
      ${
        order.notes
          ? `<div class="notes"><strong>ORDER NOTES</strong><br>${escapeHtml(order.notes)}</div>`
          : ""
      }
      <footer>Kitchen copy · Prices intentionally hidden</footer>
    </section>
  `;
}

function kotCorrectionTicket(
  restaurant: Restaurant,
  order: Order,
  removedItems: Order["items"],
  reason: string,
  printedAt: string
) {
  const correctionOrder: Order = {
    ...order,
    created_at: printedAt,
    items: removedItems
  };

  return `
    <section class="ticket">
      ${ticketHeader(restaurant, correctionOrder, "KOT CORRECTION / REMOVE", false)}
      <div class="correction">*** REMOVE THESE ITEMS ***</div>
      <div class="section">
        ${fulfilmentDetails(order, false)}
        ${order.customer_name ? `<div>Customer: ${escapeHtml(order.customer_name)}</div>` : ""}
      </div>
      ${itemsTable(restaurant, correctionOrder, false)}
      <div class="notes"><strong>REASON</strong><br>${escapeHtml(reason)}</div>
      <footer>Kitchen correction · Remove only the quantities above</footer>
    </section>
  `;
}

// Only a server-generated PNG data URL is ever embedded (never a remote URL).
function stampClaimBlock(restaurant: Restaurant, qrDataUrl: string | null | undefined) {
  if (!qrDataUrl || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(qrDataUrl)) {
    return "";
  }
  const reward = restaurant.loyalty_reward_description?.trim();
  return `
      <div class="stamp-claim">
        <div class="stamp-claim-title">Collect your stamp</div>
        <img alt="" src="${qrDataUrl}">
        <div>Scan within 24 hours and confirm your number on WhatsApp.</div>
        ${reward ? `<div>Collect ${escapeHtml(String(restaurant.loyalty_stamps_required ?? ""))} for a free ${escapeHtml(reward)}.</div>` : ""}
      </div>`;
}

function receiptTicket(
  restaurant: Restaurant,
  order: Order,
  reprint: boolean,
  stampClaimQr?: string | null,
  taxInvoice?: IssuedTaxInvoice | null,
  provisional = false
) {
  if (taxInvoice) {
    return taxInvoiceTicket(restaurant, order, taxInvoice, stampClaimQr);
  }

  return `
    <section class="ticket">
      ${ticketHeader(restaurant, order, provisional ? "PROVISIONAL BILL" : "ORDER RECEIPT", reprint)}
      <div class="section">
        ${restaurant.address ? `<div>${escapeHtml(restaurant.address)}</div>` : ""}
        <div>WhatsApp: ${escapeHtml(restaurant.whatsapp_number)}</div>
      </div>
      <div class="section">
        <div>Customer: ${escapeHtml(order.customer_name)}</div>
        <div>Phone: ${escapeHtml(order.customer_phone)}</div>
        ${fulfilmentDetails(order, true)}
      </div>
      ${itemsTable(restaurant, order, true)}
      <div class="totals">
        <div><span>Subtotal</span><span>${escapeHtml(formatCurrency(order.subtotal, restaurant))}</span></div>
        ${
          Number(order.discount_amount ?? 0) > 0
            ? `<div><span>${escapeHtml(orderDiscountLabel(order))}</span><span>-${escapeHtml(formatCurrency(Number(order.discount_amount), restaurant))}</span></div>`
            : ""
        }
        ${
          Number(order.delivery_fee) > 0
            ? `<div><span>Delivery fee</span><span>${escapeHtml(formatCurrency(order.delivery_fee, restaurant))}</span></div>`
            : ""
        }
        ${
          Number(order.loyalty_discount) > 0
            ? `<div><span>Loyalty discount</span><span>-${escapeHtml(formatCurrency(order.loyalty_discount, restaurant))}</span></div>`
            : ""
        }
        <div class="grand-total"><span>Total</span><span>${escapeHtml(formatCurrency(order.total, restaurant))}</span></div>
      </div>
      <div class="section">
        <div>Payment: ${escapeHtml(order.payment_method === "Online Payment" ? "PAID ONLINE" : order.payment_method ?? "Unpaid")}</div>
        ${order.notes ? `<div>Notes: ${escapeHtml(order.notes)}</div>` : ""}
      </div>
      ${stampClaimBlock(restaurant, stampClaimQr)}
      <footer>Thank you for your order.<br>${
        provisional
          ? "Printed while offline. Provisional bill, not a tax invoice.<br>Ask us for the final bill once we are back online."
          : "This is an order receipt, not a tax invoice."
      }</footer>
    </section>
  `;
}

function formatDocumentDate(value: string, restaurant: Restaurant) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: restaurant.time_zone ?? "Asia/Dubai"
  }).format(new Date(value));
}

function sameCalendarDay(first: string, second: string, restaurant: Restaurant) {
  const day = (value: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: restaurant.time_zone ?? "Asia/Dubai" }).format(new Date(value));
  return day(first) === day(second);
}

function sellerBlock(document: TaxDocument) {
  return `
      <div class="section seller">
        <div class="important">${escapeHtml(document.seller_name)}</div>
        <div>${escapeHtml(document.seller_address)}</div>
        <div class="trn">TRN: ${escapeHtml(document.seller_trn)}</div>
      </div>`;
}

function vatSummary(document: TaxDocument, totalLabel: string) {
  return `
        <div class="grand-total"><span>${escapeHtml(totalLabel)}</span><span>${escapeHtml(formatTaxMoney(document.gross_amount))}</span></div>
        <div><span>Amount excl. VAT</span><span>${escapeHtml(formatTaxMoney(document.taxable_amount))}</span></div>
        <div><span>VAT 5%</span><span>${escapeHtml(formatTaxMoney(document.vat_amount))}</span></div>`;
}

// Simplified tax invoice (UAE): "Tax Invoice", supplier name, address and
// TRN, sequential number, date of issue, goods supplied, total and VAT.
// Rendered from the snapshot taken at issue, never from the live order, so a
// reprint shows exactly what was issued.
function taxInvoiceTicket(
  restaurant: Restaurant,
  order: Order,
  invoice: IssuedTaxInvoice,
  stampClaimQr?: string | null
) {
  const lines = invoice.invoice_lines;
  const items = groupBillLines(lines?.items ?? order.items);
  const rows = items
    .map(
      (item) => `
        <tr>
          <td class="quantity">${escapeHtml(item.quantity)}×</td>
          <td>
            ${escapeHtml(item.name)}
            <div class="unit-price">@ ${escapeHtml(formatTaxMoney(Number(item.price)))}</div>
            ${(item.options ?? []).map((option) => `<div class="option-line">+ ${escapeHtml(option.name)}</div>`).join("")}
          </td>
          <td class="money">${escapeHtml(formatTaxMoney(Number(item.price) * Number(item.quantity)))}</td>
        </tr>`
    )
    .join("");
  const discount = lines?.discount_amount ?? 0;
  const discountLabel = lines?.promo_code
    ? `Promo ${lines.promo_code}`
    : lines?.discount_reason
      ? `Discount (${lines.discount_reason})`
      : "Discount";
  const supplyDiffers = !sameCalendarDay(invoice.issued_at, invoice.supply_date, restaurant);

  return `
    <section class="ticket">
      <header>
        <h1>${escapeHtml(restaurant.name)}</h1>
        <div class="ticket-title">TAX INVOICE</div>
        ${invoice.newly_issued ? "" : '<div class="reprint">*** COPY ***</div>'}
        <div class="important">Invoice No: ${escapeHtml(invoice.doc_label)}</div>
        <div>Date: ${escapeHtml(formatDocumentDate(invoice.issued_at, restaurant))}</div>
        ${supplyDiffers ? `<div>Date of supply: ${escapeHtml(formatDocumentDate(invoice.supply_date, restaurant))}</div>` : ""}
        <div>Order #${escapeHtml(orderReference(order.id))} · ${escapeHtml(fulfilmentLabel(order))}</div>
      </header>
      ${sellerBlock(invoice)}
      <div class="section">
        <div>Customer: ${escapeHtml(order.customer_name)}</div>
        ${fulfilmentDetails(order, true)}
      </div>
      <table>
        <thead>
          <tr><th>Qty</th><th>Item</th><th class="money">Amount</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="totals">
        ${lines ? `<div><span>Subtotal</span><span>${escapeHtml(formatTaxMoney(lines.subtotal))}</span></div>` : ""}
        ${discount > 0 ? `<div><span>${escapeHtml(discountLabel)}</span><span>-${escapeHtml(formatTaxMoney(discount))}</span></div>` : ""}
        ${(lines?.delivery_fee ?? 0) > 0 ? `<div><span>Delivery fee</span><span>${escapeHtml(formatTaxMoney(lines?.delivery_fee ?? 0))}</span></div>` : ""}
        ${(lines?.loyalty_discount ?? 0) > 0 ? `<div><span>Loyalty discount</span><span>-${escapeHtml(formatTaxMoney(lines?.loyalty_discount ?? 0))}</span></div>` : ""}
        ${vatSummary(invoice, "Total incl. VAT")}
      </div>
      <div class="section">
        <div>Payment: ${escapeHtml(order.payment_method === "Online Payment" ? "PAID ONLINE" : order.payment_method ?? "Unpaid")}</div>
      </div>
      ${stampClaimBlock(restaurant, stampClaimQr)}
      <footer>Prices include VAT at 5%.<br>Thank you for your order.</footer>
    </section>
  `;
}

function creditNoteTicket(restaurant: Restaurant, order: Order, creditNote: TaxDocument) {
  return `
    <section class="ticket">
      <header>
        <h1>${escapeHtml(restaurant.name)}</h1>
        <div class="ticket-title">TAX CREDIT NOTE</div>
        <div class="important">Credit Note No: ${escapeHtml(creditNote.doc_label)}</div>
        <div>Date: ${escapeHtml(formatDocumentDate(creditNote.issued_at, restaurant))}</div>
        ${
          creditNote.credited_invoice_label
            ? `<div>Against invoice: ${escapeHtml(creditNote.credited_invoice_label)}${
                creditNote.credited_invoice_issued_at
                  ? ` (${escapeHtml(formatDocumentDate(creditNote.credited_invoice_issued_at, restaurant))})`
                  : ""
              }</div>`
            : ""
        }
        <div>Order #${escapeHtml(orderReference(order.id))}</div>
      </header>
      ${sellerBlock(creditNote)}
      <div class="section">
        <div>Customer: ${escapeHtml(order.customer_name)}</div>
        <div>Reason: ${escapeHtml(creditNote.reason ?? "")}</div>
      </div>
      <div class="totals">
        ${vatSummary(creditNote, "Credited incl. VAT")}
      </div>
      <footer>This credit note reduces the invoice above.</footer>
    </section>
  `;
}

function printableDocument(content: string, title: string) {
  return `<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>${escapeHtml(title)}</title>
        <style>
          @page { size: 80mm auto; margin: 4mm; }
          * { box-sizing: border-box; }
          html, body { margin: 0; padding: 0; background: #fff; color: #000; }
          body { width: 72mm; font-family: Arial, Helvetica, sans-serif; font-size: 12px; line-height: 1.35; }
          .ticket { width: 100%; }
          .ticket + .ticket { break-before: page; page-break-before: always; }
          header { border-bottom: 2px dashed #000; padding-bottom: 8px; text-align: center; }
          h1 { margin: 0 0 3px; font-size: 20px; }
          .ticket-title { margin: 4px 0; font-size: 16px; font-weight: 900; }
          .reprint { margin: 5px 0; border: 2px solid #000; padding: 3px; font-size: 15px; font-weight: 900; }
          .correction { margin: 8px 0; border: 4px double #000; padding: 8px 4px; text-align: center; font-size: 18px; font-weight: 900; }
          .status { margin-top: 4px; font-weight: 800; }
          .section { border-bottom: 1px dashed #000; padding: 7px 0; }
          .important { font-size: 16px; font-weight: 900; }
          table { width: 100%; border-collapse: collapse; margin: 7px 0; }
          th { border-bottom: 1px solid #000; padding: 4px 2px; text-align: left; }
          td { border-bottom: 1px dotted #777; padding: 7px 2px; vertical-align: top; font-size: 13px; font-weight: 700; }
          .quantity { width: 12mm; font-size: 16px; font-weight: 900; }
          .unit-price { margin-top: 1px; font-size: 11px; font-weight: 400; }
          .trn { font-weight: 900; }
          .option-line { margin-top: 2px; padding-left: 6px; font-size: 12px; font-weight: 900; }
          .money { text-align: right; white-space: nowrap; }
          .notes { margin: 8px 0; border: 2px solid #000; padding: 7px; font-size: 14px; }
          .totals { border-top: 1px dashed #000; padding: 7px 0; }
          .totals > div { display: flex; justify-content: space-between; gap: 8px; margin: 3px 0; }
          .grand-total { border-top: 2px solid #000; margin-top: 6px !important; padding-top: 6px; font-size: 16px; font-weight: 900; }
          .stamp-claim { border-bottom: 1px dashed #000; padding: 8px 0; text-align: center; font-size: 11px; }
          .stamp-claim img { display: block; width: 32mm; height: 32mm; margin: 4px auto; }
          .stamp-claim-title { font-size: 14px; font-weight: 900; }
          footer { border-top: 2px dashed #000; margin-top: 8px; padding-top: 8px; text-align: center; font-size: 10px; }
          @media screen {
            body { margin: 16px auto; box-shadow: 0 0 20px rgba(0,0,0,.15); padding: 4mm; min-height: 100vh; }
          }
        </style>
      </head>
      <body>${content}</body>
    </html>`;
}

// Builds the full printable HTML document for the requested ticket kinds.
export function renderOrderTickets({
  order,
  restaurant,
  kinds,
  reprint,
  stampClaimQr = null,
  taxInvoice = null,
  provisional = false
}: {
  order: Order;
  restaurant: Restaurant;
  kinds: PrintKind[];
  reprint: Record<PrintKind, boolean>;
  /** Receipt-only "Scan to collect your stamp" QR (PNG data URL). */
  stampClaimQr?: string | null;
  /** VAT-registered restaurants: the receipt prints as this tax invoice. */
  taxInvoice?: IssuedTaxInvoice | null;
  /** The order is only on this device so far: the receipt is a provisional bill. */
  provisional?: boolean;
}): string {
  const content = kinds
    .map((kind) =>
      kind === "kot"
        ? kotTicket(restaurant, order, reprint.kot)
        : receiptTicket(restaurant, order, reprint.receipt, stampClaimQr, taxInvoice, provisional)
    )
    .join("");

  return printableDocument(
    content,
    `${restaurant.name} order ${orderReference(order.id)}`
  );
}

export function renderTaxCreditNote({
  creditNote,
  order,
  restaurant
}: {
  creditNote: TaxDocument;
  order: Order;
  restaurant: Restaurant;
}): string {
  return printableDocument(
    creditNoteTicket(restaurant, order, creditNote),
    `${restaurant.name} credit note ${creditNote.doc_label}`
  );
}

export function renderKotCorrectionTicket({
  order,
  printedAt = new Date().toISOString(),
  reason,
  removedItems,
  restaurant
}: {
  order: Order;
  printedAt?: string;
  reason: string;
  removedItems: Order["items"];
  restaurant: Restaurant;
}): string {
  return printableDocument(
    kotCorrectionTicket(restaurant, order, removedItems, reason, printedAt),
    `${restaurant.name} KOT correction ${orderReference(order.id)}`
  );
}

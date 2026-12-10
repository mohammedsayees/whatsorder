import type { StaffOrderPayload } from "@/lib/staff-order-payload";
export async function submitStaffOrderAction(payload: StaffOrderPayload) {
  const result = await fetch("/__staff", { method: "POST", body: JSON.stringify(payload) });
  if (!result.ok) throw new Error("Network unavailable");
  return result.json();
}
export async function collectPaymentAndCompleteAction(data: FormData) {
 const result = await fetch("/__payment", { method: "POST", body: JSON.stringify(Object.fromEntries(data)) });
 if (!result.ok) throw new Error("Payment failed");
 window.dispatchEvent(new Event("fixture-completed"));
}
export const updateOrderStatusAction = collectPaymentAndCompleteAction;
export async function recordOrderPrintEventsAction() {}
export const addItemsToOrderAction = async (_id: string, payload: unknown) => {
 const result = await fetch("/__addition", { method: "POST", body: JSON.stringify(payload) });
 return result.json();
};
export async function createQuickProduct(input: unknown) {
 const result = await fetch("/__product", { method: "POST", body: JSON.stringify(input) });
 if (!result.ok) throw new Error("Connection interrupted");
 return result.json();
}
export async function applyOrderDiscountAction(orderId: string, input: unknown) {
 const result = await fetch("/__discount", { method: "POST", body: JSON.stringify({ orderId, input }) });
 return result.json();
}
export async function checkPromoCodeAction(slug: string, code: string, items: string) {
 const result = await fetch("/__promo", { method: "POST", body: JSON.stringify({ slug, code, items }) });
 return result.json();
}
// Counter stamp-card lookup: the fixture has no customers, so nothing to show.
export async function lookupStampCustomerAction(_phone: string) {
  return null;
}
// Credit customers are not part of the browser fixture; the picker never renders.
export async function attachCreditCustomerAndChargeAction(_orderId: string, _customerId: string) {
  return { error: "Not available in the browser fixture." };
}
// VAT tax invoices: the fixture restaurant is not VAT-registered, so receipts
// print as plain order receipts.
export async function issueTaxInvoiceForReceiptAction(_orderId: string) {
  return { ok: true as const, invoice: null };
}
export async function listOrderTaxDocumentsAction(_orderId: string) {
  return { ok: true as const, documents: [] };
}
export async function sendFeedbackAction(_previous: unknown, data: FormData) {
 const result = await fetch("/__feedback", { method: "POST", body: JSON.stringify(Object.fromEntries(data)) });
 return result.json();
}
export async function saveDashboardPushSubscriptionAction() {
 return { ok: true };
}
export async function removeDashboardPushSubscriptionAction() {
 return { ok: true };
}

type State = { error?: string; success?: string; duplicateWarning?: string };
const send = (action: string) => async (_previous: unknown, data: FormData): Promise<State> => {
  const result = await fetch("/__vendors", {
    method: "POST", body: JSON.stringify({ action, ...Object.fromEntries(data) })
  });
  return result.json();
};
export const tidyPaidOutsAction = send("tidy");
export const mergeVendorsAction = send("merge");
export const saveVendorAction = send("save");
export const setVendorStatusAction = send("status");
export const addShiftPaidOutAction = send("cash");
export const addShiftCardPaidOutAction = send("card");
export const setPaidOutVendorAction = send("set");
export const createFinanceExpenseAction = send("bill");
export const approveFinanceDocumentAction = send("scan");
export const payBillsFromPaidOutAction = send("use-on-bills");
export const convertPaidOutToExpenseAction = send("convert");
export const setBillVendorAction = send("bill-vendor");
export const recordPaymentAction = send("pay");
export const undoBillPaymentAction = send("undo-payment");
export const closeShiftAction = send("close-shift");
// The rest of the shift forms are not part of the browser fixture.
const unavailable = send("unavailable");
export {
  unavailable as attachPaidOutReceiptAction, unavailable as addOtherIncomeAction,
  unavailable as assignUnassignedOrdersAction, unavailable as closeBusinessDayAction,
  unavailable as declareCashCountAction,
  unavailable as openShiftAction, unavailable as recordCashCheckAction, unavailable as voidOtherIncomeAction,
  unavailable as voidShiftCardPaidOutAction, unavailable as voidShiftPaidOutAction
};

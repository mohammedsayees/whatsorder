"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { updateOrderStatusAction } from "@/app/actions";
import {
  attachCreditCustomerAndChargeAction,
  collectPaymentAndCompleteAction
} from "@/app/admin/orders/actions";
import { StaffCreditCustomerSelector } from "@/components/admin/StaffCreditCustomerSelector";
import { useSetPendingOrderStatus } from "@/components/admin/OptimisticOrderStatus";
import {
  canCancelOrder,
  getNextOrderActionLabel,
  getNextOrderStatus
} from "@/lib/order-status";
import type {
  CountryCode,
  CustomerCreditSummary,
  FulfilmentType,
  OrderStatus,
  PaymentMethod,
  Restaurant,
  StaffCreditCustomerOption
} from "@/lib/types";

const basePaymentOptions: { label: string; value: PaymentMethod }[] = [
  { label: "Complete · Cash", value: "Cash on Delivery" },
  { label: "Complete · Card", value: "Card on Delivery" }
];

export function OrderStatusActions({
  fulfilmentType,
  canManageCredit = false,
  credit,
  creditCustomers = [],
  restaurant,
  countryCode,
  orderId,
  onboardingTest = false,
  orderTotal = 0,
  paymentMethod,
  status,
  showCancel = true
}: {
  fulfilmentType: FulfilmentType;
  canManageCredit?: boolean;
  credit?: CustomerCreditSummary;
  /** Enabled credit customers, so one can be attached after the KOT. */
  creditCustomers?: StaffCreditCustomerOption[];
  restaurant?: Restaurant;
  countryCode?: CountryCode;
  orderId: string;
  onboardingTest?: boolean;
  orderTotal?: number;
  paymentMethod: PaymentMethod | null;
  status: OrderStatus;
  showCancel?: boolean;
}) {
  const router = useRouter();
  const setPendingStatus = useSetPendingOrderStatus();
  const [error, setError] = useState<string | null>(null);
  const [submittingStatus, setSubmittingStatus] = useState<OrderStatus | null>(null);
  const [collecting, setCollecting] = useState<PaymentMethod | null>(null);
  const nextStatus = getNextOrderStatus(fulfilmentType, status);
  const cancellable = canCancelOrder(status);
  // An unpaid ticket (no payment method yet) must capture payment when it is
  // completed, so the final step asks how the customer paid.
  const completingNeedsPayment = nextStatus === "Completed" && paymentMethod === null;
  const busy = submittingStatus !== null || collecting !== null;
  const standardPaymentOptions =
    countryCode === "IN"
      ? [...basePaymentOptions, { label: "Complete · UPI", value: "UPI" as const }]
      : basePaymentOptions;
  const paymentOptions: Array<{
    label: string;
    value: PaymentMethod;
    disabled?: boolean;
  }> = [
    ...standardPaymentOptions,
    ...(credit?.account.is_enabled
      ? [
          {
            label: "Complete · Credit",
            value: "Customer Credit" as const,
            disabled: credit.available < orderTotal
          }
        ]
      : [])
  ];

  async function runAction(action: (data: FormData) => Promise<void>, data: FormData) {
    setError(null);
    try {
      await action(data);
      if (onboardingTest && data.get("status") === "Accepted") {
        router.replace("/admin/orders?onboarding=accepted");
      }
    }
    catch { setError("The change could not be saved. Please retry."); }
    finally { setCollecting(null); setSubmittingStatus(null); setPendingStatus(orderId, null); }
  }

  if (!nextStatus && !cancellable) {
    return (
      <p className="mt-3 rounded-lg bg-stone-100 px-3 py-2 text-center text-sm font-bold text-stone-600">
        Order {status.toLowerCase()}
      </p>
    );
  }

  return (
    <div className="mt-2 space-y-2">
      {error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : null}
      {nextStatus && completingNeedsPayment ? (
        <details className="group rounded-lg bg-ink text-white">
          <summary className="focus-ring flex cursor-pointer list-none items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-black [&::-webkit-details-marker]:hidden">
            <CheckCircle2 size={17} />
            Complete & collect payment
          </summary>
          <div className="grid grid-cols-2 gap-2 border-t border-white/15 p-2 sm:grid-cols-3">
            {paymentOptions.map((option) => (
              <form
                action={(data) => runAction(collectPaymentAndCompleteAction, data)}
                key={option.value}
                onSubmit={() => {
                  setCollecting(option.value);
                  setPendingStatus(orderId, "Completed");
                }}
              >
                <input name="order_id" type="hidden" value={orderId} />
                <input name="payment_method" type="hidden" value={option.value} />
                <button
                  className="focus-ring inline-flex w-full items-center justify-center gap-2 rounded-lg bg-white px-3 py-3 text-sm font-black text-ink disabled:opacity-60"
                  disabled={busy || option.disabled}
                  title={
                    option.disabled
                      ? "This order would exceed the customer's credit limit."
                      : undefined
                  }
                  type="submit"
                >
                  {collecting === option.value ? (
                    <Loader2 className="animate-spin" size={16} />
                  ) : (
                    <CheckCircle2 size={16} />
                  )}
                  {option.label}
                </button>
              </form>
            ))}
          </div>
          {credit?.account.is_enabled ? (
            <p className="px-3 pb-3 text-center text-xs font-semibold text-blue-100">
              Credit available: {countryCode === "IN" ? "INR" : "AED"} {credit.available.toFixed(2)}
              {credit.available < orderTotal ? " · Limit too low for this order" : ""}
            </p>
          ) : (
            restaurant && creditCustomers.length > 0 ? (
              <AttachCreditCustomer
                canManageCredit={canManageCredit}
                creditCustomers={creditCustomers}
                disabled={busy}
                onDone={() => router.refresh()}
                orderId={orderId}
                orderTotal={orderTotal}
                restaurant={restaurant}
              />
            ) : null
          )}
        </details>
      ) : nextStatus ? (
        <form
          action={(data) => runAction(updateOrderStatusAction, data)}
          onSubmit={() => {
            setSubmittingStatus(nextStatus);
            setPendingStatus(orderId, nextStatus);
          }}
        >
          <input name="order_id" type="hidden" value={orderId} />
          <input name="status" type="hidden" value={nextStatus} />
          <button
            className="focus-ring inline-flex w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-black text-white disabled:opacity-60"
            disabled={busy}
            type="submit"
          >
            {submittingStatus === nextStatus ? (
              <Loader2 className="animate-spin" size={17} />
            ) : (
              <CheckCircle2 size={17} />
            )}
            {getNextOrderActionLabel(nextStatus)}
          </button>
        </form>
      ) : null}

      {showCancel && cancellable ? <CancelOrderAction orderId={orderId} /> : null}
    </div>
  );
}

function AttachCreditCustomer({
  canManageCredit,
  creditCustomers,
  disabled,
  onDone,
  orderId,
  orderTotal,
  restaurant
}: {
  canManageCredit: boolean;
  creditCustomers: StaffCreditCustomerOption[];
  disabled: boolean;
  onDone: () => void;
  orderId: string;
  orderTotal: number;
  restaurant: Restaurant;
}) {
  const [customerId, setCustomerId] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selected = creditCustomers.find((customer) => customer.id === customerId);

  async function charge() {
    if (!selected) return;
    setPending(true);
    setError(null);
    try {
      const result = await attachCreditCustomerAndChargeAction(orderId, selected.id);
      if (result.error) setError(result.error);
      else onDone();
    } catch {
      setError("Customer Credit could not be recorded. Please retry.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-2 rounded-b-lg bg-white p-2 text-ink">
      <StaffCreditCustomerSelector
        canManageCredit={canManageCredit}
        customers={creditCustomers}
        disabled={disabled || pending}
        onClear={() => setCustomerId("")}
        onSelect={(customer) => setCustomerId(customer.id)}
        restaurant={restaurant}
        selectedCustomerId={customerId}
        total={orderTotal}
      />
      {error ? <p role="alert" className="text-xs font-bold text-rose-700">{error}</p> : null}
      {selected ? (
        <button
          className="focus-ring inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-3 py-3 text-sm font-black text-white disabled:opacity-50"
          disabled={disabled || pending || orderTotal > selected.available}
          onClick={charge}
          type="button"
        >
          {pending ? <Loader2 className="animate-spin" size={16} /> : <CheckCircle2 size={16} />}
          Complete · Credit · {selected.name}
        </button>
      ) : null}
    </div>
  );
}

export function CancelOrderAction({ orderId }: { orderId: string }) {
  const setPendingStatus = useSetPendingOrderStatus();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  return (
    <form
      className="mt-2"
      action={async (data) => {
        setError(null);
        try {
          await updateOrderStatusAction(data);
        } catch {
          setError("The order could not be cancelled. Please retry.");
        } finally {
          setSubmitting(false);
          setPendingStatus(orderId, null);
        }
      }}
      onSubmit={(event) => {
        const reason = window.prompt(
          "Why is this order being cancelled? This will be saved in the order history."
        );

        if (!reason?.trim()) {
          event.preventDefault();
          return;
        }

        const reasonInput = event.currentTarget.elements.namedItem("reason");
        if (reasonInput instanceof HTMLInputElement) reasonInput.value = reason.trim();
        setSubmitting(true);
        setPendingStatus(orderId, "Cancelled");
      }}
    >
      <input name="order_id" type="hidden" value={orderId} />
      <input name="status" type="hidden" value="Cancelled" />
      <input name="reason" type="hidden" />
      <button
        className="focus-ring inline-flex w-full items-center justify-center gap-2 rounded-lg border border-rose-200 px-4 py-2.5 text-sm font-black text-rose-700 hover:bg-rose-50 disabled:opacity-60"
        disabled={submitting}
        type="submit"
      >
        {submitting ? <Loader2 className="animate-spin" size={16} /> : <XCircle size={16} />}
        Cancel order
      </button>
      {error ? <p className="mt-2 text-xs font-bold text-rose-700">{error}</p> : null}
    </form>
  );
}

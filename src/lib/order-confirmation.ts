import "server-only";

import { getOrderPushAuthorization } from "@/lib/push-auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { isClientOrderId } from "@/lib/staff-order-payload";
import { recordOrderWork } from "@/lib/order-workload";
import type { OrderProgressSnapshot, StatusEvent } from "@/lib/order-progress";
import type { CustomerRiderView } from "@/lib/rider-location";
import { getCustomerRiderView } from "@/lib/rider-location-data";
import type { CartLine, FulfilmentType, OrderStatus } from "@/lib/types";
import { asOnlinePaymentStatus, type OnlinePaymentStatus } from "@/lib/stripe/order-payment-rules";
import type { OrderReceipt } from "@/lib/order-receipt";

export type OrderConfirmation = {
  id: string;
  items: CartLine[];
  total: number;
  status: OrderStatus;
  whatsapp_message: string;
  created_at: string | null;
  fulfilment_type: FulfilmentType | null;
  /** Status history for the customer timeline: statuses and times only. */
  status_events: StatusEvent[];
  /** Car pickup: when the customer said they arrived, and where they parked. */
  customer_arrived_at: string | null;
  customer_arrival_note: string | null;
  /** Assigned rider (name, phone, recent position) while out for delivery. */
  rider: CustomerRiderView | null;
  /** "Pay online" state; null for cash/card-on-collection orders. */
  online_payment_status?: OnlinePaymentStatus | null;
  /** Totals breakdown, payment method and where the order goes; null if unreadable. */
  receipt?: OrderReceipt | null;
};

async function authorizedClient(restaurantId: string, orderId: string) {
  if (!isClientOrderId(orderId)) return null;
  const authorization = await getOrderPushAuthorization(orderId);
  if (authorization?.restaurantId !== restaurantId || authorization.orderId !== orderId) {
    return null;
  }
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("Order confirmation is temporarily unavailable.");
  return admin;
}

function readHistory(admin: NonNullable<ReturnType<typeof getSupabaseAdmin>>, restaurantId: string, orderId: string) {
  // Staff names, roles and reasons stay private: statuses and times only.
  return admin
    .from("order_status_events")
    .select("to_status,created_at")
    .eq("restaurant_id", restaurantId)
    .eq("order_id", orderId)
    .order("created_at", { ascending: true })
    .limit(50);
}

export async function loadOrderProgress(
  restaurantId: string,
  orderId: string
): Promise<OrderProgressSnapshot | null> {
  const admin = await authorizedClient(restaurantId, orderId);
  if (!admin) return null;
  recordOrderWork(restaurantId, "progress");
  const columns = "status,created_at,fulfilment_type";
  const readOrder = (projection: string) => admin.from("orders").select(projection)
    .eq("restaurant_id", restaurantId).eq("id", orderId).maybeSingle();
  const [order, history] = await Promise.all([
    readOrder(columns + ",customer_arrived_at,customer_arrival_note"),
    readHistory(admin, restaurantId, orderId)
  ]);
  // Keep tracking working on installations predating car pickup.
  const result = order.error?.code === "42703" ? await readOrder(columns) : order;
  if (result.error) throw new Error("Order progress unavailable");
  if (!result.data) return null;
  const row = result.data as unknown as Omit<OrderProgressSnapshot, "status_events" | "rider">;
  return {
    ...row,
    status_events: history.error ? [] : (history.data ?? []) as StatusEvent[],
    rider: await getCustomerRiderView(restaurantId, orderId, {
      status: row.status, fulfilment_type: row.fulfilment_type
    })
  };
}

export async function loadPaymentStatus(restaurantId: string, orderId: string) {
  const admin = await authorizedClient(restaurantId, orderId);
  if (!admin) return null;
  recordOrderWork(restaurantId, "payment");
  const { data, error } = await admin.from("orders").select("online_payment_status")
    .eq("restaurant_id", restaurantId).eq("id", orderId).maybeSingle();
  if (error) throw new Error("Payment status unavailable");
  return asOnlinePaymentStatus(data?.online_payment_status);
}

// A URL reference alone never authorizes access to the order or its message.
export async function loadOrderConfirmation(
  restaurantId: string,
  orderId: string,
  /** The page wants the receipt; the 15s status poll does not. */
  options: { receipt?: boolean } = {}
): Promise<OrderConfirmation | null> {
  const admin = await authorizedClient(restaurantId, orderId);
  if (!admin) return null;
  const [orderResult, eventsResult, arrivalResult, paymentResult, receiptResult] = await Promise.all([
    admin
      .from("orders")
      .select("id,items,total,status,whatsapp_message,created_at,fulfilment_type")
      .eq("restaurant_id", restaurantId)
      .eq("id", orderId)
      .maybeSingle(),
    readHistory(admin, restaurantId, orderId),
    // Separate read so the page still loads if the arrival columns are not
    // deployed yet (migration 20261119120000_car_pickup_arrivals).
    admin
      .from("orders")
      .select("customer_arrived_at,customer_arrival_note")
      .eq("restaurant_id", restaurantId)
      .eq("id", orderId)
      .maybeSingle(),
    // Separate read for the same reason (20261124120000_online_order_payments).
    admin
      .from("orders")
      .select("online_payment_status")
      .eq("restaurant_id", restaurantId)
      .eq("id", orderId)
      .maybeSingle(),
    // Receipt details are a nicety too: a failure hides the breakdown only.
    options.receipt
      ? admin
          .from("orders")
          .select(
            "subtotal,delivery_fee,discount_amount,loyalty_discount,promo_code,payment_method,delivery_address,table_number,car_plate_number"
          )
          .eq("restaurant_id", restaurantId)
          .eq("id", orderId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null })
  ]);
  if (orderResult.error) {
    throw new Error("Order confirmation could not be loaded. Please retry.");
  }
  if (!orderResult.data) return null;
  const order = orderResult.data as Omit<
    OrderConfirmation,
    "status_events" | "customer_arrived_at" | "customer_arrival_note" | "rider" | "online_payment_status" | "receipt"
  >;
  const arrival = arrivalResult.error
    ? null
    : (arrivalResult.data as {
        customer_arrived_at?: string | null;
        customer_arrival_note?: string | null;
      } | null);
  // The timeline is a nicety: an events failure still shows the order.
  const statusEvents = eventsResult.error
    ? []
    : ((eventsResult.data ?? []) as StatusEvent[]);
  return {
    ...order,
    created_at: order.created_at ?? null,
    fulfilment_type: order.fulfilment_type ?? null,
    status_events: statusEvents,
    customer_arrived_at: arrival?.customer_arrived_at ?? null,
    customer_arrival_note: arrival?.customer_arrival_note ?? null,
    online_payment_status: paymentResult.error
      ? null
      : asOnlinePaymentStatus((paymentResult.data as { online_payment_status?: unknown } | null)?.online_payment_status),
    receipt: receiptResult.error ? null : ((receiptResult.data as OrderReceipt | null) ?? null),
    rider: await getCustomerRiderView(restaurantId, orderId, {
      status: order.status,
      fulfilment_type: order.fulfilment_type ?? null
    })
  };
}


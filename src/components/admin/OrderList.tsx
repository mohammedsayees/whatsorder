import { OrderTimer } from "./OrderTimer";
import { orderTarget, orderTiming } from "@/lib/order-timing";
import Link from "next/link";
import { formatLineOptions } from "@/lib/cart-line";
import { formatCurrency } from "@/lib/currency";
import { formatRestaurantShortDateTime } from "@/lib/date-time";
import type {
  Customer,
  DeliveryRider,
  Order,
  OrderRiderAssignment,
  Restaurant,
  StaffCreditCustomerOption
} from "@/lib/types";
import {
  OptimisticOrderStatusProvider,
  OrderStatusBadge
} from "@/components/admin/OptimisticOrderStatus";
import { CarArrivalBadge, NewOrderAlertCard } from "@/components/admin/NewOrderAlerts";
import {
  CancelOrderAction,
  OrderStatusActions
} from "@/components/admin/OrderStatusActions";
import { PaymentMethodControl } from "@/components/admin/PaymentMethodControl";
import { onlinePaymentStaffLabel } from "@/lib/stripe/order-payment-rules";
import { RequestFeedbackButton } from "@/components/admin/RequestFeedbackButton";
import { OrderPrintActions } from "@/components/admin/OrderPrintActions";
import {
  CarFront,
  Gift,
  MapPin,
  MessageCircle,
  MinusCircle,
  PlusCircle,
  ShoppingBag,
  Truck,
  Utensils
} from "lucide-react";
import type { OrderPaymentChange } from "@/lib/data";
import { RiderAssignmentControl } from "@/components/admin/RiderAssignmentControl";
import type { CustomerCreditMaps } from "@/lib/customer-credit-data";
import { canReduceStaffOrderItems } from "@/lib/order-item-reductions";
import { canDiscountOrder, orderDiscountLabel } from "@/lib/order-discount";
import { OrderDiscountAction } from "@/components/admin/OrderDiscountAction";
import { orderSource } from "@/lib/order-source";
import {
  OrderCardDisclosure,
  OrderCardMoreButton,
  OrderCardMorePanel
} from "@/components/admin/OrderCardDisclosure";

export function OrderList({
  highlightedOrderId,
  orders,
  restaurant,
  riders = [],
  riderAssignments = {},
  customers = [],
  customerCredit = { byCustomerId: {}, byPhone: {} },
  creditCustomers = [],
  canManageCredit = false,
  discountLimitPercent = null,
  paymentChanges = {}
}: {
  highlightedOrderId?: string;
  orders: Order[];
  restaurant: Restaurant;
  riders?: DeliveryRider[];
  riderAssignments?: Record<string, OrderRiderAssignment>;
  customers?: Customer[];
  customerCredit?: CustomerCreditMaps;
  creditCustomers?: StaffCreditCustomerOption[];
  canManageCredit?: boolean;
  /** Most this user may discount (% of subtotal); null = unlimited. */
  discountLimitPercent?: number | null;
  paymentChanges?: Record<string, OrderPaymentChange>;
}) {
  const customersByPhone = new Map(customers.map((customer) => [customer.phone, customer]));

  return (
    <OptimisticOrderStatusProvider>
    <div className="space-y-3">
      {orders.map((order) => {
        const customer = customersByPhone.get(order.customer_phone);
        const isRepeatCustomer = Number(customer?.total_orders ?? 0) > 1;
        // Walk-in tickets have no phone, so there is no customer history to
        // label them "new" or "repeat" against.
        const hasCustomerPhone = Boolean(order.customer_phone?.trim());
        const fulfilmentType = order.fulfilment_type ?? "delivery";
        const fulfilment =
          fulfilmentType === "delivery"
            ? { label: "Delivery", icon: Truck, className: "bg-blue-50 text-blue-700" }
            : fulfilmentType === "takeaway"
              ? {
                  label: "Takeaway",
                  icon: ShoppingBag,
                  className: "bg-amber-50 text-amber-800"
                }
              : fulfilmentType === "car_pickup"
                ? {
                  label: "Car Pickup",
                  icon: CarFront,
                  className: "bg-violet-50 text-violet-700"
                  }
                : {
                    label: "Dine In",
                    icon: Utensils,
                    className: "bg-emerald-50 text-emerald-700"
                  };
        const FulfilmentIcon = fulfilment.icon;
        const target = orderTarget(restaurant, fulfilmentType);
        const timing = orderTiming(order, target, Date.now());
        const shortOrderId = order.id.slice(-8).toUpperCase();
        const itemCount = order.items.reduce((total, item) => total + item.quantity, 0);
        const hasDiscount = Number(order.discount_amount ?? 0) > 0;
        // Items cannot change underneath a discount on an unpaid ticket; a
        // paid ticket's additions become a separate (undiscounted) order.
        const canAddItems =
          order.status !== "Cancelled" &&
          !(order.status === "Completed" && order.payment_method === null) &&
          !(hasDiscount && order.payment_method === null);
        const canRemoveItems = canReduceStaffOrderItems(order);
        const isOperational = !["Completed", "Cancelled"].includes(order.status);

        return (
          <NewOrderAlertCard
            focus={highlightedOrderId === order.id}
            key={order.id}
            orderId={order.id}
            urgent={timing.tone === "red"}
          >
            {/* Compact card: ~4 short lines, with "More" inline next to the item
                count rather than on its own strip, so 3–4 orders fit on a
                768px-tall counter screen. The disclosure also hides the item
                preview while the full Items list is open. */}
            <OrderCardDisclosure>
            <div className="grid gap-x-4 gap-y-2 px-3 py-2.5 lg:grid-cols-[minmax(0,1fr)_16rem] lg:items-start">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-black text-stone-500">#{shortOrderId}</span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-black ${fulfilment.className}`}
                  >
                    <FulfilmentIcon size={13} />
                    {fulfilment.label}
                  </span>
                  <OrderStatusBadge orderId={order.id} status={order.status} />
                  <OrderTimer order={order} target={target} />
                  {order.parent_order_id ? (
                    <span className="rounded-full bg-violet-100 px-2.5 py-1 text-xs font-black text-violet-800">
                      Add-on #{order.parent_order_id.slice(-8).toUpperCase()}
                    </span>
                  ) : null}
                  {orderSource(order) === "whatsapp_chat" ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-black text-emerald-800">
                      <MessageCircle aria-hidden="true" size={13} />
                      WhatsApp chat
                    </span>
                  ) : null}
                </div>
                <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <h3 className="font-black">{order.customer_name}</h3>
                  <span className="text-sm font-bold text-stone-500">
                    {fulfilmentType === "dine_in" && order.table_number
                      ? `Table ${order.table_number}`
                      : order.delivery_area || order.customer_phone}
                  </span>
                  <span className="text-xs font-semibold text-stone-500">
                    {formatRestaurantShortDateTime(order.created_at, restaurant)}
                  </span>
                </div>

                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-sm font-bold text-stone-700 group-data-[more-open]/order:hidden">
                  {order.items.slice(0, 3).map((item, index) => (
                    <span key={`${order.id}-summary-${index}-${item.item_id}`}>
                      {item.quantity}× {item.name}
                    </span>
                  ))}
                  {order.items.length > 3 ? (
                    <span className="text-stone-500">+{order.items.length - 3} more</span>
                  ) : null}
                </div>
                <div className="mt-0.5 flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-stone-500">
                    {itemCount} item{itemCount === 1 ? "" : "s"}
                    {hasCustomerPhone
                      ? isRepeatCustomer
                        ? " · Repeat customer"
                        : " · New customer"
                      : null}
                  </p>
                  <OrderCardMoreButton />
                </div>
              </div>

              <div className="min-w-0">
                <div className="flex items-center justify-between gap-3 lg:justify-end">
                  <span className={`text-xs font-black ${order.payment_method ? "text-emerald-700" : "text-amber-700"}`}>
                    {order.payment_method === "Online Payment"
                      ? "Paid online"
                      : order.payment_method
                        ? `Paid · ${order.payment_method.replace(" on Delivery", "")}`
                        : onlinePaymentStaffLabel(order.online_payment_status) ?? "Unpaid"}
                  </span>
                  <p className="text-lg font-black">{formatCurrency(order.total, restaurant)}</p>
                </div>
                {hasDiscount ? (
                  <p className="mt-0.5 text-right text-xs font-bold text-leaf" title={order.discount_reason ?? undefined}>
                    {orderDiscountLabel(order)} −{formatCurrency(Number(order.discount_amount), restaurant)}
                    {order.discount_reason ? <span className="font-semibold text-stone-500"> · {order.discount_reason}</span> : null}
                  </p>
                ) : null}
                {order.status === "Completed" && Number(order.points_earned ?? 0) > 0 ? (
                  <p className="mt-1 flex items-center justify-end gap-1 text-sm font-bold text-leaf">
                    <Gift size={15} />
                    {order.points_earned} points earned
                  </p>
                ) : null}
                {isOperational && order.online_payment_status === "pending" && !order.payment_method ? (
                  <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">
                    Customer chose Pay online and hasn&apos;t paid yet. Wait for &ldquo;Paid online&rdquo; before preparing, or collect payment on completion.
                  </p>
                ) : null}
                {isOperational ? (
                  <OrderStatusActions
                    canManageCredit={canManageCredit}
                    creditCustomers={creditCustomers}
                    restaurant={restaurant}
                    credit={
                      (order.customer_id
                        ? customerCredit.byCustomerId[order.customer_id]
                        : undefined) ?? customerCredit.byPhone[order.customer_phone]
                    }
                    countryCode={restaurant.country_code}
                    fulfilmentType={fulfilmentType}
                    key={`${order.id}-${order.status}`}
                    orderId={order.id}
                    onboardingTest={highlightedOrderId === order.id}
                    orderTotal={Number(order.total)}
                    paymentMethod={order.payment_method}
                    showCancel={false}
                    status={order.status}
                  />
                ) : null}
              </div>
            </div>

            <OrderCardMorePanel>
              <div className="grid gap-4 border-t border-stone-100 bg-white p-4 lg:grid-cols-3">
                <div>
                  <p className="text-xs font-black uppercase tracking-wide text-stone-500">Items</p>
                  <div className="mt-2 space-y-1 text-sm">
                    {order.items.map((item, index) => (
                      <div key={`${order.id}-${index}-${item.item_id}`}>
                        <p className="font-bold">{item.quantity}× {item.name}</p>
                        {formatLineOptions(item.options) ? (
                          <p className="pl-4 text-xs text-stone-500">{formatLineOptions(item.options)}</p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                  {order.notes ? <p className="mt-3 text-sm text-stone-600"><strong>Notes:</strong> {order.notes}</p> : null}
                </div>

                <div className="text-sm text-stone-600">
                  <p className="text-xs font-black uppercase tracking-wide text-stone-500">Customer</p>
                  <p className="mt-2">
                    <strong className="text-stone-800">Phone:</strong>{" "}
                    {hasCustomerPhone ? order.customer_phone : <span className="text-stone-400">Not provided</span>}
                  </p>
                  {fulfilmentType === "delivery" ? (
                    <div className="mt-2 rounded-lg border border-stone-200 bg-stone-50 p-3">
                      <p><strong className="text-stone-800">Area:</strong> {order.delivery_area}</p>
                      <p className="mt-1"><strong className="text-stone-800">Address:</strong> {order.delivery_address}</p>
                      <p className="mt-1"><strong className="text-stone-800">Landmark:</strong> {order.delivery_landmark || "Not provided"}</p>
                      {order.delivery_google_maps_url ? (
                        <a className="focus-ring mt-3 inline-flex items-center gap-2 rounded-full bg-leaf px-3 py-2 text-xs font-black text-white" href={order.delivery_google_maps_url} rel="noreferrer" target="_blank">
                          <MapPin size={14} /> Open in Google Maps
                        </a>
                      ) : null}
                    </div>
                  ) : fulfilmentType === "car_pickup" ? (
                    <div className="mt-2 rounded-lg bg-violet-50 p-3 text-violet-900">
                      <p className="font-black">Plate: {order.car_plate_number || "Not provided"}</p>
                      <p className="mt-1">Car: {order.car_description || "No colour/model provided"}</p>
                      <CarArrivalBadge orderId={order.id} />
                    </div>
                  ) : fulfilmentType === "dine_in" ? (
                    <p className="mt-2 rounded-lg bg-emerald-50 p-3 font-black text-emerald-900">Table: {order.table_number || "Not provided"}</p>
                  ) : null}
                  {fulfilmentType === "delivery" && isOperational ? (
                    <RiderAssignmentControl
                      assignment={riderAssignments[order.id]}
                      orderId={order.id}
                      riders={riders}
                    />
                  ) : null}
                </div>
                <div>
                  <p className="text-xs font-black uppercase tracking-wide text-stone-500">Actions</p>
                  {/* In here rather than on the card face: rarely used, and
                      it cost every collapsed card a line. */}
                  {isOperational && canDiscountOrder(order) ? (
                    <OrderDiscountAction
                      key={`${order.id}-${order.discount_amount ?? 0}`}
                      limitPercent={discountLimitPercent}
                      order={order}
                      restaurant={restaurant}
                    />
                  ) : null}
                  {canAddItems ? (
                    <Link
                      className="focus-ring mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-leaf px-4 py-2 text-sm font-black text-leaf hover:bg-mint"
                      href={`/admin/orders/${order.id}/add-items`}
                    >
                      <PlusCircle size={16} />
                      Add items
                    </Link>
                  ) : null}
                  {canRemoveItems ? (
                    <Link
                      className="focus-ring mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-rose-300 px-4 py-2 text-sm font-black text-rose-700 hover:bg-rose-50"
                      href={`/admin/orders/${order.id}/edit-items`}
                    >
                      <MinusCircle size={16} />
                      Remove items
                    </Link>
                  ) : null}
                  {order.payment_method ? (
                    <PaymentMethodControl
                      change={paymentChanges[order.id] ?? null}
                      countryCode={restaurant.country_code}
                      orderId={order.id}
                      paymentMethod={order.payment_method}
                    />
                  ) : null}
                  <OrderPrintActions order={order} restaurant={restaurant} />
                  {order.status === "Completed" ? (
                    <RequestFeedbackButton orderId={order.id} />
                  ) : null}
                  {isOperational ? <CancelOrderAction orderId={order.id} /> : null}
                </div>
              </div>
            </OrderCardMorePanel>
            </OrderCardDisclosure>
          </NewOrderAlertCard>
        );
      })}
    </div>
    </OptimisticOrderStatusProvider>
  );
}

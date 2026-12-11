import { NotificationDeliveryStatus } from "@/components/admin/NotificationDeliveryStatus";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Plus, Search, X } from "lucide-react";
import { discountLimitPercentForRole } from "@/lib/order-discount";
import { OrderList } from "@/components/admin/OrderList";
import { PaginationNav } from "@/components/admin/PaginationNav";
import { CurrentShiftBanner } from "@/components/admin/CurrentShiftBanner";
import { DashboardAppCards } from "@/components/admin/DashboardAppCards";
import { dashboardPushPublicKey } from "@/lib/dashboard-push";
import { OrderFilterPanel } from "@/components/admin/OrderFilterPanel";
import {
  getCustomersByPhones,
  getAdminOrdersPage,
  getOrderPaymentChanges,
  type AdminOrderStatusView,
  type OrderFulfilmentView
} from "@/lib/data";
import { requireRestaurantAdmin } from "@/lib/super-admin-auth";
import { getCurrentShiftView } from "@/lib/shift-data";
import {
  getDeliveryRiders,
  getLatestOrderRiderAssignments
} from "@/lib/rider-data";
import {
  getCustomerCreditSummariesForOrders,
  getSelectableCreditCustomers
} from "@/lib/customer-credit-data";
import { parseOrderSourceView, type OrderSourceView } from "@/lib/order-source";

const primaryStatusTabs: { label: string; value: "active" | "completed" | "cancelled" }[] = [
  { label: "Active", value: "active" },
  { label: "Completed", value: "completed" },
  { label: "Cancelled", value: "cancelled" }
];

const operationalStatusOptions: { label: string; value: AdminOrderStatusView }[] = [
  { label: "All statuses", value: "active" },
  { label: "New", value: "new" },
  { label: "Preparing", value: "preparing" },
  { label: "Ready", value: "ready" },
  { label: "Out for delivery", value: "out_for_delivery" }
];

const fulfilmentTabs: { label: string; value: OrderFulfilmentView }[] = [
  { label: "All", value: "all" },
  { label: "Delivery", value: "delivery" },
  { label: "Takeaway", value: "takeaway" },
  { label: "Dine-in", value: "dine_in" },
  { label: "Bring to My Car", value: "car_pickup" }
];

const sourceOptions: { label: string; value: OrderSourceView }[] = [
  { label: "All sources", value: "all" },
  { label: "Menu link", value: "customer" },
  { label: "Staff", value: "staff" },
  { label: "WhatsApp chat", value: "whatsapp_chat" }
];

const selectClassName =
  "focus-ring w-full rounded-lg border border-stone-200 bg-white py-2 pl-3 pr-8 text-sm font-bold text-stone-700";

const orderIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function positivePage(value?: string) {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

function ordersHref({
  fulfilment,
  page = 1,
  q,
  sort,
  source,
  status
}: {
  fulfilment: OrderFulfilmentView;
  page?: number;
  q: string;
  sort: "oldest" | "overdue";
  source: OrderSourceView;
  status: AdminOrderStatusView;
}) {
  const params = new URLSearchParams({ fulfilment, page: String(page), sort, status });
  if (q) params.set("q", q);
  if (source !== "all") params.set("source", source);
  return `/admin/orders?${params.toString()}`;
}

export default async function AdminOrdersPage({
  searchParams
}: {
  searchParams: Promise<{
    fulfilment?: string;
    page?: string;
    q?: string;
    status?: string;
    sort?: string;
    source?: string;
    highlight?: string;
    onboarding?: string;
  }>;
}) {
  const [session, query] = await Promise.all([
    requireRestaurantAdmin(),
    searchParams
  ]);
  const { restaurant } = session;
  const allStatusOptions = [...primaryStatusTabs, ...operationalStatusOptions];
  const status = allStatusOptions.some((tab) => tab.value === query.status)
    ? (query.status as AdminOrderStatusView)
    : "active";
  const fulfilment = fulfilmentTabs.some((tab) => tab.value === query.fulfilment)
    ? (query.fulfilment as OrderFulfilmentView)
    : "all";
  const sort = query.sort === "overdue" ? "overdue" : "oldest";
  const source = parseOrderSourceView(query.source);
  const q = query.q?.trim().slice(0, 80) ?? "";
  const highlightedOrderId = orderIdPattern.test(query.highlight ?? "")
    ? query.highlight
    : undefined;
  const requestedPage = positivePage(query.page);
  const isOperational = status !== "completed" && status !== "cancelled";
  const primaryStatus = isOperational ? "active" : status;
  // Non-default filters, shown as a count on the phone "Filters" button.
  const activeFilterCount =
    (isOperational && status !== "active" ? 1 : 0) +
    (fulfilment !== "all" ? 1 : 0) +
    (source !== "all" ? 1 : 0) +
    (isOperational && sort !== "oldest" ? 1 : 0);

  // Riders do not depend on which orders are on the page, so they load with
  // the first batch instead of waiting for it.
  const [ordersPage, currentShift, riders] = await Promise.all([
    getAdminOrdersPage(restaurant.id, {
      fulfilment,
      search: q,
      sort,
      source,
      page: requestedPage,
      pageSize: 25,
      status
    }),
    getCurrentShiftView(session),
    getDeliveryRiders(restaurant.id)
  ]);
  if (ordersPage.totalPages > 0 && requestedPage > ordersPage.totalPages) {
    redirect(
      ordersHref({ fulfilment, page: ordersPage.totalPages, q, sort, source, status })
    );
  }

  const orderIds = ordersPage.items.map((order) => order.id);
  const [customers, paymentChanges, riderAssignments, customerCredit] = await Promise.all([
    getCustomersByPhones(
      restaurant.id,
      ordersPage.items.map((order) => order.customer_phone)
    ),
    getOrderPaymentChanges(
      restaurant.id,
      orderIds
    ),
    getLatestOrderRiderAssignments(restaurant.id, orderIds),
    getCustomerCreditSummariesForOrders(restaurant, ordersPage.items)
  ]);
  // Only unpaid open tickets can still take a credit customer after the KOT.
  const creditCustomers =
    isOperational && ordersPage.items.some((order) => !order.payment_method)
      ? await getSelectableCreditCustomers(restaurant)
      : [];
  const visibleHighlightedOrderId = ordersPage.items.some(
    (order) => order.id === highlightedOrderId
  )
    ? highlightedOrderId
    : undefined;

  return (
    <main className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
      {/* One header row: title, shift strip, alerts status, New order. Counter
          terminals are ~768px tall, so every line here hides an order below.
          On phones the shift strip (and any install/alerts card) wraps to its
          own row via order-last + basis-full. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-2xl font-black">Orders</h1>
        <CurrentShiftBanner
          className="order-last min-w-0 basis-full sm:order-none sm:flex-1 sm:basis-0"
          currentShift={currentShift}
          restaurant={restaurant}
        />
        {/* Install the dashboard as an app; new-order alerts on this device. */}
        <DashboardAppCards pushPublicKey={dashboardPushPublicKey()} restaurantId={restaurant.id} />
        <Link
          className="focus-ring ml-auto inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg bg-leaf px-3 py-2 text-sm font-black text-white sm:ml-0"
          href="/admin/orders/new"
        >
          <Plus size={17} />
          New order
        </Link>
      </div>
      {/* Rarely shows anything; streaming it keeps its query from holding
          back the order list. */}
      <Suspense fallback={null}>
        <NotificationDeliveryStatus restaurantId={restaurant.id} />
      </Suspense>

      {query.onboarding === "test-order" && visibleHighlightedOrderId ? (
        <section className="mt-3 rounded-xl border border-violet-200 bg-violet-50 px-4 py-4 text-violet-950">
          <p className="font-black">Your test order is highlighted below</p>
          <p className="mt-1 text-sm text-violet-900/75">
            Select <strong>Accept order</strong> to finish your test and activate the full dashboard.
          </p>
        </section>
      ) : null}
      {query.onboarding === "accepted" ? (
        <section className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-4 text-emerald-950">
          <p className="font-black">Test order accepted — your store is ready</p>
          <p className="mt-1 text-sm text-emerald-900/75">
            You have completed the ordering flow. Next, get your permanent QR code and store link.
          </p>
          <Link
            className="focus-ring mt-3 inline-flex rounded-full bg-leaf px-4 py-2 text-sm font-black text-white"
            href="/admin/share"
          >
            Get QR code and store link
          </Link>
        </section>
      ) : null}

      {/* Tabs and search share one row from lg up; the dropdowns live behind
          the Filters button, which opens them as a full-width row below
          (the form is display:contents from lg up so its parts join this
          flex row). */}
      <section className="mt-3 rounded-xl border border-stone-200 bg-white p-2 lg:flex lg:flex-wrap lg:items-center lg:gap-x-3 lg:gap-y-2">
        <nav
          aria-label="Order status"
          className="-mx-2 flex gap-2 overflow-x-auto px-2 [scrollbar-width:none] lg:mx-0 lg:shrink-0 lg:px-0"
        >
          {primaryStatusTabs.map((tab) => {
            const current = primaryStatus === tab.value;
            return (
              <Link
                aria-current={current ? "page" : undefined}
                className={`shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-black ${
                  current
                    ? "bg-ink text-white"
                    : "bg-stone-100 text-stone-600 hover:bg-stone-200"
                }`}
                href={ordersHref({ fulfilment, q, sort, source, status: tab.value })}
                key={tab.value}
              >
                {tab.label}
                {/* Only the live queue's size matters mid-shift; lifetime
                    completed/cancelled totals are noise here. */}
                {tab.value === "active" ? (
                  <span
                    className={`ml-1.5 rounded-full px-1.5 py-0.5 text-xs ${
                      current ? "bg-white/20" : "bg-white"
                    }`}
                  >
                    {ordersPage.statusCounts.active}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <form
          action="/admin/orders"
          className="mt-2 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2 border-t border-stone-100 pt-2 lg:contents"
          method="get"
          role="search"
        >
          {!isOperational ? <input name="status" type="hidden" value={status} /> : null}
          {!isOperational ? <input name="sort" type="hidden" value={sort} /> : null}
          <label className="relative min-w-0 lg:flex-1">
            <span className="sr-only">Search orders</span>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-500"
              size={17}
            />
            <input
              className="focus-ring w-full rounded-lg border border-stone-200 py-2 pl-10 pr-9 text-sm font-semibold"
              defaultValue={q}
              enterKeyHint="search"
              maxLength={80}
              name="q"
              placeholder="Order #, customer or phone"
              type="search"
            />
            {q ? (
              <Link
                aria-label="Clear order search"
                className="focus-ring absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100"
                href={ordersHref({ fulfilment, q: "", sort, source, status })}
              >
                <X size={16} />
              </Link>
            ) : null}
          </label>
          <OrderFilterPanel activeCount={activeFilterCount}>
            {isOperational ? (
              <label>
                <span className="sr-only">Order status</span>
                <select
                  className={selectClassName}
                  defaultValue={status}
                  name="status"
                >
                  {operationalStatusOptions.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>
            ) : null}
            <label>
              <span className="sr-only">Order type</span>
              <select
                className={selectClassName}
                defaultValue={fulfilment}
                name="fulfilment"
              >
                {fulfilmentTabs.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.value === "all" ? "All types" : option.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Order source</span>
              <select
                className={selectClassName}
                defaultValue={source}
                name="source"
              >
                {sourceOptions.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
            {isOperational ? (
              <label>
                <span className="sr-only">Order sorting</span>
                <select
                  className={selectClassName}
                  defaultValue={sort}
                  name="sort"
                >
                  <option value="oldest">Oldest first</option>
                  <option value="overdue">Overdue first</option>
                </select>
              </label>
            ) : null}
          </OrderFilterPanel>
          {/* Search submits on Enter; dropdowns apply on change. */}
          <button className="sr-only" type="submit">
            Search
          </button>
        </form>
      </section>
      <div className="mt-3">
        {ordersPage.items.length > 0 ? (
          <OrderList
            canManageCredit={session.role !== "staff"}
            creditCustomers={creditCustomers}
            customers={customers}
            customerCredit={customerCredit}
            discountLimitPercent={discountLimitPercentForRole(
              session.role,
              restaurant.staff_discount_max_percent
            )}
            highlightedOrderId={visibleHighlightedOrderId}
            orders={ordersPage.items}
            paymentChanges={paymentChanges}
            restaurant={restaurant}
            riderAssignments={riderAssignments}
            riders={riders}
          />
        ) : (
          <div className="rounded-lg border border-dashed border-stone-300 bg-white px-5 py-14 text-center">
            <p className="font-black">No orders in this view</p>
            <p className="mt-1 text-sm text-stone-500">
              {q ? "Try a different order number, customer or phone." : "Try another status, order type or source."}
            </p>
          </div>
        )}
      </div>

      <PaginationNav
        basePath="/admin/orders"
        page={ordersPage.page}
        pageSize={ordersPage.pageSize}
        query={{ fulfilment, q, status, sort, ...(source !== "all" ? { source } : {}) }}
        total={ordersPage.total}
        totalPages={ordersPage.totalPages}
      />
    </main>
  );
}

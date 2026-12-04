import type {
  Customer,
  FulfilmentType,
  Order,
  PaymentMethod,
  RestaurantLocalization
} from "@/lib/types";
import { getRestaurantLocalization } from "@/lib/localization";
import { orderSource, orderSourceLabel, type OrderSource } from "@/lib/order-source";

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_REPORT_RANGE_DAYS = 366;

export type ReportPreset =
  | "today"
  | "yesterday"
  | "last_7_days"
  | "this_month"
  | "previous_month"
  | "custom";

export type ReportTab =
  | "overview"
  | "sales"
  | "payments"
  | "other_income"
  | "products"
  | "customers"
  | "fulfilment"
  | "sources"
  | "credit"
  | "online_payments";

/** Report tabs that belong to the in-store POS (not in the Eats Listing plan). */
export const POS_REPORT_TABS: readonly ReportTab[] = ["other_income", "customers", "credit"];

/** The tabs a plan can open: without the POS, the sales summary tabs only. */
export function reportTabsForPlan<T extends ReportTab>(tabs: readonly T[], posPlan: boolean): T[] {
  return posPlan ? [...tabs] : tabs.filter((tab) => !POS_REPORT_TABS.includes(tab));
}

export type ReportRange = {
  endDate: string;
  endExclusiveIso: string;
  label: string;
  preset: ReportPreset;
  startDate: string;
  startIso: string;
};

export type SalesReportRow = {
  averageOrderValue: number;
  date: string;
  deliveryFees: number;
  discounts: number;
  orders: number;
  sales: number;
};

export type ProductReportRow = {
  averageSellingPrice: number;
  itemId: string;
  lastSoldAt: string;
  name: string;
  orderCount: number;
  quantity: number;
  rank: number;
  sales: number;
  salesShare: number;
};

export type PaymentReportRow = {
  amount: number;
  method: PaymentMethod;
  orderCount: number;
  salesShare: number;
};

export type FulfilmentReportRow = {
  averageOrderValue: number;
  amount: number;
  fulfilment: FulfilmentType;
  orderCount: number;
  salesShare: number;
};

export type SourceReportRow = {
  averageOrderValue: number;
  amount: number;
  source: OrderSource;
  orderCount: number;
  salesShare: number;
};

export type CustomerReportRow = {
  completedOrders: number;
  marketingConsent: boolean;
  name: string;
  phone: string;
  spend: number;
};

export type RestaurantReport = {
  averageOrderValue: number;
  cancelledOrders: number;
  completedOrders: number;
  customerRows: CustomerReportRow[];
  deliveryFees: number;
  discounts: number;
  fulfilmentRows: FulfilmentReportRow[];
  marketingConsentCustomers: number;
  newCustomers: number;
  paymentRows: PaymentReportRow[];
  productRows: ProductReportRow[];
  repeatCustomers: number;
  sales: number;
  salesRows: SalesReportRow[];
  sourceRows: SourceReportRow[];
  uniqueCustomers: number;
};

function dateInRestaurant(
  value: Date,
  restaurant?: Partial<RestaurantLocalization> | null
) {
  const localization = getRestaurantLocalization(restaurant);
  return new Intl.DateTimeFormat("en-CA", {
    day: "2-digit",
    month: "2-digit",
    timeZone: localization.time_zone,
    year: "numeric"
  }).format(value);
}

function parseDate(
  value: string,
  restaurant?: Partial<RestaurantLocalization> | null
) {
  const localization = getRestaurantLocalization(restaurant);
  return new Date(`${value}T00:00:00${localization.utcOffset}`);
}

function shiftDate(
  value: string,
  days: number,
  restaurant?: Partial<RestaurantLocalization> | null
) {
  const date = parseDate(value, restaurant);
  date.setUTCDate(date.getUTCDate() + days);
  return dateInRestaurant(date, restaurant);
}

function monthStart(value: string) {
  return `${value.slice(0, 7)}-01`;
}

function previousMonthStart(
  value: string,
  restaurant?: Partial<RestaurantLocalization> | null
) {
  const date = parseDate(monthStart(value), restaurant);
  date.setUTCMonth(date.getUTCMonth() - 1);
  return dateInRestaurant(date, restaurant);
}

function validDate(
  value?: string,
  restaurant?: Partial<RestaurantLocalization> | null
) {
  if (!value || !datePattern.test(value)) {
    return null;
  }

  const parsed = parseDate(value, restaurant);
  return Number.isNaN(parsed.getTime()) || dateInRestaurant(parsed, restaurant) !== value
    ? null
    : value;
}

function formatRangeLabel(
  startDate: string,
  endDate: string,
  restaurant?: Partial<RestaurantLocalization> | null
) {
  const localization = getRestaurantLocalization(restaurant);
  const formatter = new Intl.DateTimeFormat(localization.locale, {
    dateStyle: "medium",
    timeZone: localization.time_zone
  });

  if (startDate === endDate) {
    return formatter.format(parseDate(startDate, restaurant));
  }

  return `${formatter.format(parseDate(startDate, restaurant))} – ${formatter.format(parseDate(endDate, restaurant))}`;
}

export function resolveReportRange(
  presetValue?: string,
  customStart?: string,
  customEnd?: string,
  now: Date = new Date(),
  restaurant?: Partial<RestaurantLocalization> | null
): ReportRange {
  const localization = getRestaurantLocalization(restaurant);
  const allowedPresets: ReportPreset[] = [
    "today",
    "yesterday",
    "last_7_days",
    "this_month",
    "previous_month",
    "custom"
  ];
  const preset = allowedPresets.includes(presetValue as ReportPreset)
    ? (presetValue as ReportPreset)
    : "today";
  const today = dateInRestaurant(now, restaurant);
  let startDate = today;
  let endDate = today;

  if (preset === "yesterday") {
    startDate = shiftDate(today, -1, restaurant);
    endDate = startDate;
  } else if (preset === "last_7_days") {
    startDate = shiftDate(today, -6, restaurant);
  } else if (preset === "this_month") {
    startDate = monthStart(today);
  } else if (preset === "previous_month") {
    startDate = previousMonthStart(today, restaurant);
    endDate = shiftDate(monthStart(today), -1, restaurant);
  } else if (preset === "custom") {
    const requestedStart = validDate(customStart, restaurant);
    const requestedEnd = validDate(customEnd, restaurant);

    if (requestedStart && requestedEnd && requestedStart <= requestedEnd) {
      const earliestAllowedStart = shiftDate(
        requestedEnd,
        -(MAX_REPORT_RANGE_DAYS - 1),
        restaurant
      );
      startDate = requestedStart < earliestAllowedStart
        ? earliestAllowedStart
        : requestedStart;
      endDate = requestedEnd;
    } else {
      startDate = monthStart(today);
    }
  }

  return {
    endDate,
    endExclusiveIso: `${shiftDate(endDate, 1, restaurant)}T00:00:00${localization.utcOffset}`,
    label: formatRangeLabel(startDate, endDate, restaurant),
    preset,
    startDate,
    startIso: `${startDate}T00:00:00${localization.utcOffset}`
  };
}

function fulfilmentLabel(value: FulfilmentType) {
  const labels: Record<FulfilmentType, string> = {
    car_pickup: "Bring to My Car",
    delivery: "Delivery",
    dine_in: "Dine-in",
    takeaway: "Takeaway"
  };

  return labels[value];
}

export function getFulfilmentReportLabel(value: FulfilmentType) {
  return fulfilmentLabel(value);
}

export function buildRestaurantReport(
  orders: Order[],
  customers: Customer[] = [],
  restaurant?: Partial<RestaurantLocalization> | null
): RestaurantReport {
  const completed = orders.filter((order) => order.status === "Completed");
  const cancelledOrders = orders.filter((order) => order.status === "Cancelled").length;
  const sales = completed.reduce((sum, order) => sum + Number(order.total), 0);
  const deliveryFees = completed.reduce(
    (sum, order) => sum + Number(order.delivery_fee),
    0
  );
  const discounts = completed.reduce(
    (sum, order) =>
      sum + Number(order.loyalty_discount) + Number(order.discount_amount ?? 0),
    0
  );
  const salesByDate = new Map<string, SalesReportRow>();
  const products = new Map<
    string,
    Omit<ProductReportRow, "averageSellingPrice" | "rank" | "salesShare">
  >();
  const payments = new Map<PaymentMethod, { amount: number; orderCount: number }>();
  const fulfilments = new Map<
    FulfilmentType,
    { amount: number; orderCount: number }
  >();
  const sources = new Map<OrderSource, { amount: number; orderCount: number }>();
  const customerMap = new Map<
    string,
    Omit<CustomerReportRow, "marketingConsent">
  >();

  for (const order of completed) {
    const date = dateInRestaurant(new Date(order.created_at), restaurant);
    const daily = salesByDate.get(date) ?? {
      averageOrderValue: 0,
      date,
      deliveryFees: 0,
      discounts: 0,
      orders: 0,
      sales: 0
    };
    daily.orders += 1;
    daily.sales += Number(order.total);
    daily.deliveryFees += Number(order.delivery_fee);
    daily.discounts +=
      Number(order.loyalty_discount) + Number(order.discount_amount ?? 0);
    daily.averageOrderValue = daily.sales / daily.orders;
    salesByDate.set(date, daily);

    if (order.payment_method) {
      const payment = payments.get(order.payment_method) ?? {
        amount: 0,
        orderCount: 0
      };
      payment.amount += Number(order.total);
      payment.orderCount += 1;
      payments.set(order.payment_method, payment);
    }

    const fulfilment = fulfilments.get(order.fulfilment_type) ?? {
      amount: 0,
      orderCount: 0
    };
    fulfilment.amount += Number(order.total);
    fulfilment.orderCount += 1;
    fulfilments.set(order.fulfilment_type, fulfilment);

    const sourceKey = orderSource(order);
    const source = sources.get(sourceKey) ?? { amount: 0, orderCount: 0 };
    source.amount += Number(order.total);
    source.orderCount += 1;
    sources.set(sourceKey, source);

    const customer = customerMap.get(order.customer_phone) ?? {
      completedOrders: 0,
      name: order.customer_name,
      phone: order.customer_phone,
      spend: 0
    };
    customer.completedOrders += 1;
    customer.spend += Number(order.total);
    customerMap.set(order.customer_phone, customer);

    const productsSeen = new Set<string>();
    for (const item of order.items) {
      const itemId = item.item_id || item.name;
      const product = products.get(itemId) ?? {
        itemId,
        lastSoldAt: order.created_at,
        name: item.name,
        orderCount: 0,
        quantity: 0,
        sales: 0
      };
      product.quantity += Number(item.quantity);
      product.sales += Number(item.price) * Number(item.quantity);

      if (!productsSeen.has(itemId)) {
        product.orderCount += 1;
        productsSeen.add(itemId);
      }

      if (order.created_at > product.lastSoldAt) {
        product.lastSoldAt = order.created_at;
        product.name = item.name;
      }
      products.set(itemId, product);
    }
  }

  const consentByPhone = new Map(
    customers.map((customer) => [
      customer.phone,
      customer.marketing_opt_in && customer.consent_marketing
    ])
  );
  const customerRows = [...customerMap.values()]
    .map((customer) => ({
      ...customer,
      marketingConsent: consentByPhone.get(customer.phone) === true
    }))
    .toSorted(
      (first, second) =>
        second.spend - first.spend ||
        second.completedOrders - first.completedOrders ||
        first.name.localeCompare(second.name)
    );
  const productSales = [...products.values()].reduce(
    (sum, product) => sum + product.sales,
    0
  );

  return {
    averageOrderValue: completed.length > 0 ? sales / completed.length : 0,
    cancelledOrders,
    completedOrders: completed.length,
    customerRows,
    deliveryFees,
    discounts,
    fulfilmentRows: [...fulfilments.entries()]
      .map(([fulfilment, values]) => ({
        amount: values.amount,
        averageOrderValue: values.amount / values.orderCount,
        fulfilment,
        orderCount: values.orderCount,
        salesShare: sales > 0 ? (values.amount / sales) * 100 : 0
      }))
      .toSorted((first, second) => second.amount - first.amount),
    marketingConsentCustomers: customerRows.filter(
      (customer) => customer.marketingConsent
    ).length,
    newCustomers: customerRows.filter((customer) => customer.completedOrders === 1).length,
    sourceRows: [...sources.entries()]
      .map(([source, values]) => ({
        amount: values.amount,
        averageOrderValue: values.amount / values.orderCount,
        source,
        orderCount: values.orderCount,
        salesShare: sales > 0 ? (values.amount / sales) * 100 : 0
      }))
      .toSorted((first, second) => second.amount - first.amount),
    paymentRows: [...payments.entries()]
      .map(([method, values]) => ({
        amount: values.amount,
        method,
        orderCount: values.orderCount,
        salesShare: sales > 0 ? (values.amount / sales) * 100 : 0
      }))
      .toSorted((first, second) => second.amount - first.amount),
    productRows: [...products.values()]
      .toSorted(
        (first, second) =>
          second.quantity - first.quantity ||
          second.sales - first.sales ||
          first.name.localeCompare(second.name)
      )
      .map((product, index) => ({
        ...product,
        averageSellingPrice:
          product.quantity > 0 ? product.sales / product.quantity : 0,
        rank: index + 1,
        salesShare: productSales > 0 ? (product.sales / productSales) * 100 : 0
      })),
    repeatCustomers: customerRows.filter(
      (customer) => customer.completedOrders >= 2
    ).length,
    sales,
    salesRows: [...salesByDate.values()].toSorted((first, second) =>
      first.date.localeCompare(second.date)
    ),
    uniqueCustomers: customerRows.length
  };
}

export function csvCell(value: string | number | boolean) {
  const rawValue = String(value);
  const stringValue =
    typeof value === "string" && /^[\t\r ]*[=+\-@]/.test(rawValue)
      ? `'${rawValue}`
      : rawValue;
  return /[",\n]/.test(stringValue)
    ? `"${stringValue.replaceAll('"', '""')}"`
    : stringValue;
}

export function reportToCsv(tab: ReportTab, report: RestaurantReport) {
  const rows: Array<Array<string | number | boolean>> = [];

  if (tab === "sales" || tab === "overview") {
    rows.push(["Date", "Completed orders", "Sales", "Average order", "Delivery fees", "Discounts"]);
    report.salesRows.forEach((row) =>
      rows.push([
        row.date,
        row.orders,
        row.sales.toFixed(2),
        row.averageOrderValue.toFixed(2),
        row.deliveryFees.toFixed(2),
        row.discounts.toFixed(2)
      ])
    );
  } else if (tab === "payments") {
    rows.push(["Payment method", "Completed orders", "Amount", "Sales share %"]);
    report.paymentRows.forEach((row) =>
      rows.push([
        row.method,
        row.orderCount,
        row.amount.toFixed(2),
        row.salesShare.toFixed(2)
      ])
    );
  } else if (tab === "products") {
    rows.push(["Rank", "Product", "Quantity", "Orders", "Sales", "Average selling price", "Sales share %", "Last sold"]);
    report.productRows.forEach((row) =>
      rows.push([
        row.rank,
        row.name,
        row.quantity,
        row.orderCount,
        row.sales.toFixed(2),
        row.averageSellingPrice.toFixed(2),
        row.salesShare.toFixed(2),
        row.lastSoldAt
      ])
    );
  } else if (tab === "customers") {
    rows.push(["Customer", "Phone", "Completed orders", "Spend", "Marketing consent"]);
    report.customerRows.forEach((row) =>
      rows.push([
        row.name,
        row.phone,
        row.completedOrders,
        row.spend.toFixed(2),
        row.marketingConsent ? "Yes" : "No"
      ])
    );
  } else if (tab === "sources") {
    rows.push(["Order source", "Completed orders", "Sales", "Average order", "Sales share %"]);
    report.sourceRows.forEach((row) =>
      rows.push([
        orderSourceLabel(row.source),
        row.orderCount,
        row.amount.toFixed(2),
        row.averageOrderValue.toFixed(2),
        row.salesShare.toFixed(2)
      ])
    );
  } else {
    rows.push(["Fulfilment", "Completed orders", "Sales", "Average order", "Sales share %"]);
    report.fulfilmentRows.forEach((row) =>
      rows.push([
        fulfilmentLabel(row.fulfilment),
        row.orderCount,
        row.amount.toFixed(2),
        row.averageOrderValue.toFixed(2),
        row.salesShare.toFixed(2)
      ])
    );
  }

  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

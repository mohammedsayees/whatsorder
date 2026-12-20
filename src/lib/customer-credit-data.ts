import "server-only";

import { calculateCustomerCreditSummary } from "@/lib/customer-credit";
import type { CreditReportInput } from "@/lib/customer-credit-report";
import type { StatementBill, StatementEntry, StatementInput } from "@/lib/customer-credit-statement";
import { getSupabaseAdmin } from "@/lib/supabase";
import type {
  Customer,
  CustomerCreditAccount,
  CustomerCreditEntry,
  CustomerCreditPortfolio,
  CustomerCreditReminder,
  CustomerCreditSummary,
  Order,
  Restaurant,
  StaffCreditCustomerOption
} from "@/lib/types";

function localDateString(timeZone: string, date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

export type CustomerCreditMaps = {
  byCustomerId: Record<string, CustomerCreditSummary>;
  byPhone: Record<string, CustomerCreditSummary>;
};

type CustomerCreditSnapshotRow = {
  customer_id: string;
  customer_name: string;
  customer_phone: string;
  account: CustomerCreditAccount;
  balance: number | string;
  overdue: number | string;
  available: number | string;
  oldest_outstanding_due_date: string | null;
  last_reminder: CustomerCreditReminder | null;
};

async function getCustomerCreditSnapshotRows(
  restaurantId: string,
  options: {
    customerIds?: string[];
    phones?: string[];
    enabledOnly?: boolean;
    limit?: number;
  } = {}
): Promise<CustomerCreditSnapshotRow[]> {
  const admin = getSupabaseAdmin();
  if (!admin) return [];

  const { data, error } = await admin.rpc("get_customer_credit_snapshots", {
    target_restaurant_id: restaurantId,
    requested_customer_ids: options.customerIds ?? [],
    requested_customer_phones: options.phones ?? [],
    requested_enabled_only: options.enabledOnly ?? false,
    requested_limit: options.limit ?? 250
  });
  if (error) {
    throw new Error("Customer credit summaries could not be loaded.");
  }
  return Array.isArray(data) ? (data as CustomerCreditSnapshotRow[]) : [];
}

function snapshotSummary(row: CustomerCreditSnapshotRow): CustomerCreditSummary {
  return {
    account: {
      ...row.account,
      credit_limit: Number(row.account.credit_limit),
      terms_days: Number(row.account.terms_days)
    },
    balance: Number(row.balance),
    overdue: Number(row.overdue),
    available: Number(row.available),
    oldestOutstandingDueDate: row.oldest_outstanding_due_date,
    entries: [],
    lastReminder: row.last_reminder
  };
}

function snapshotMaps(rows: CustomerCreditSnapshotRow[]): CustomerCreditMaps {
  const maps: CustomerCreditMaps = { byCustomerId: {}, byPhone: {} };
  for (const row of rows) {
    const summary = snapshotSummary(row);
    maps.byCustomerId[row.customer_id] = summary;
    maps.byPhone[row.customer_phone] = summary;
  }
  return maps;
}

export async function getCustomerCreditSummaries(
  restaurant: Restaurant,
  customers: Pick<Customer, "id" | "phone">[]
): Promise<CustomerCreditMaps> {
  if (customers.length === 0) {
    return { byCustomerId: {}, byPhone: {} };
  }
  const admin = getSupabaseAdmin();
  if (!admin) return { byCustomerId: {}, byPhone: {} };

  const customerIds = customers.map((customer) => customer.id);
  const accountsResult = await admin
    .from("customer_credit_accounts")
    .select(
      "id, restaurant_id, customer_id, is_enabled, credit_limit, terms_days, reminders_enabled, created_at, updated_at"
    )
    .eq("restaurant_id", restaurant.id)
    .in("customer_id", customerIds);
  if (accountsResult.error) {
    throw new Error("Customer credit accounts could not be loaded.");
  }

  const accounts = (accountsResult.data ?? []) as CustomerCreditAccount[];
  if (accounts.length === 0) {
    return { byCustomerId: {}, byPhone: {} };
  }
  const accountIds = accounts.map((account) => account.id);
  const [entriesResult, remindersResult] = await Promise.all([
    admin
      .from("customer_credit_entries")
      .select(
        "id, restaurant_id, account_id, order_id, entry_type, amount, due_date, payment_method, note, actor_user_id, created_at"
      )
      .eq("restaurant_id", restaurant.id)
      .in("account_id", accountIds)
      .order("created_at", { ascending: false }),
    admin
      .from("customer_credit_reminders")
      .select(
        "id, restaurant_id, account_id, reminder_on, reminder_kind, is_manual, balance_snapshot, overdue_snapshot, delivery_status, delivery_reason, transport_message_id, sent_by_user_id, created_at"
      )
      .eq("restaurant_id", restaurant.id)
      .in("account_id", accountIds)
      .order("created_at", { ascending: false })
  ]);
  if (entriesResult.error || remindersResult.error) {
    throw new Error("Customer credit history could not be loaded.");
  }

  const entries = (entriesResult.data ?? []) as CustomerCreditEntry[];
  const reminders = (remindersResult.data ?? []) as CustomerCreditReminder[];
  const firstReminderByAccount = new Map<string, CustomerCreditReminder>();
  for (const reminder of reminders) {
    if (!firstReminderByAccount.has(reminder.account_id)) {
      firstReminderByAccount.set(reminder.account_id, reminder);
    }
  }

  const today = localDateString(restaurant.time_zone ?? "Asia/Dubai");
  const entriesByAccount = new Map<string, CustomerCreditEntry[]>();
  for (const entry of entries) {
    const accountEntries = entriesByAccount.get(entry.account_id) ?? [];
    accountEntries.push(entry);
    entriesByAccount.set(entry.account_id, accountEntries);
  }
  const byCustomerId: Record<string, CustomerCreditSummary> = {};
  for (const account of accounts) {
    byCustomerId[account.customer_id] = calculateCustomerCreditSummary(
      account,
      entriesByAccount.get(account.id) ?? [],
      today,
      firstReminderByAccount.get(account.id) ?? null
    );
  }

  const customerById = new Map(customers.map((customer) => [customer.id, customer]));
  const byPhone: Record<string, CustomerCreditSummary> = {};
  for (const [customerId, summary] of Object.entries(byCustomerId)) {
    const customer = customerById.get(customerId);
    if (customer) byPhone[customer.phone] = summary;
  }
  return { byCustomerId, byPhone };
}

export async function getCustomerCreditSummariesByPhones(
  restaurant: Restaurant,
  phones: string[]
) {
  const uniquePhones = [...new Set(phones.filter(Boolean))];
  if (uniquePhones.length === 0) return {};
  return snapshotMaps(
    await getCustomerCreditSnapshotRows(restaurant.id, {
      phones: uniquePhones,
      limit: uniquePhones.length
    })
  ).byPhone;
}

export async function getCustomerCreditSummariesForOrders(
  restaurant: Restaurant,
  orders: Pick<Order, "customer_id" | "customer_phone">[]
): Promise<CustomerCreditMaps> {
  const customerIds = [
    ...new Set(orders.map((order) => order.customer_id).filter(Boolean) as string[])
  ];
  const fallbackPhones = [
    ...new Set(
      orders
        .filter((order) => !order.customer_id)
        .map((order) => order.customer_phone)
        .filter(Boolean)
    )
  ];
  if (customerIds.length === 0 && fallbackPhones.length === 0) {
    return { byCustomerId: {}, byPhone: {} };
  }
  return snapshotMaps(
    await getCustomerCreditSnapshotRows(restaurant.id, {
      customerIds,
      phones: fallbackPhones,
      limit: customerIds.length + fallbackPhones.length
    })
  );
}

export async function getSelectableCreditCustomers(
  restaurant: Restaurant
): Promise<StaffCreditCustomerOption[]> {
  const rows = await getCustomerCreditSnapshotRows(restaurant.id, {
    enabledOnly: true,
    limit: 250
  });
  return rows.map((row) => ({
    id: row.customer_id,
    name: row.customer_name,
    phone: row.customer_phone,
    balance: Number(row.balance),
    overdue: Number(row.overdue),
    available: Number(row.available),
    credit_limit: Number(row.account.credit_limit),
    terms_days: Number(row.account.terms_days)
  }));
}

export async function getCustomerCreditPortfolio(restaurantId: string) {
  const admin = getSupabaseAdmin();
  if (!admin) {
    return { enabled_customers: 0, outstanding: 0, overdue: 0 };
  }
  const { data, error } = await admin.rpc("customer_credit_portfolio", {
    target_restaurant_id: restaurantId
  });
  if (error) throw new Error("Customer credit portfolio could not be loaded.");
  const value = (data ?? {}) as Partial<CustomerCreditPortfolio>;
  return {
    enabled_customers: Number(value.enabled_customers ?? 0),
    outstanding: Number(value.outstanding ?? 0),
    overdue: Number(value.overdue ?? 0)
  } satisfies CustomerCreditPortfolio;
}

const creditReportPageSize = 1000;
const creditReportMaxEntries = 50_000;

/**
 * Every credit account of one restaurant with its full ledger, for the
 * Reports > Credit tab. Scoped by restaurant_id on every query (service-role
 * client bypasses RLS). Disabled accounts are included so balances left on
 * them are still reported.
 */
export async function getCustomerCreditReportInputs(
  restaurantId: string
): Promise<CreditReportInput[]> {
  const admin = getSupabaseAdmin();
  if (!admin) return [];

  const accountsResult = await admin
    .from("customer_credit_accounts")
    .select("id, customer_id, is_enabled, credit_limit, terms_days")
    .eq("restaurant_id", restaurantId)
    .limit(5000);
  if (accountsResult.error) {
    throw new Error("Customer credit accounts could not be loaded.");
  }
  const accounts = (accountsResult.data ?? []) as Array<
    Pick<CustomerCreditAccount, "id" | "customer_id" | "is_enabled" | "credit_limit" | "terms_days">
  >;
  if (accounts.length === 0) return [];

  const customerIds = accounts.map((account) => account.customer_id);
  const customers = new Map<string, { name: string; phone: string }>();
  for (let index = 0; index < customerIds.length; index += 200) {
    const { data, error } = await admin
      .from("customers")
      .select("id, name, phone")
      .eq("restaurant_id", restaurantId)
      .in("id", customerIds.slice(index, index + 200));
    if (error) throw new Error("Credit customers could not be loaded.");
    for (const row of (data ?? []) as Array<{ id: string; name: string; phone: string }>) {
      customers.set(row.id, { name: row.name, phone: row.phone });
    }
  }

  const entriesByAccount = new Map<string, CreditReportInput["entries"]>();
  for (let from = 0; ; from += creditReportPageSize) {
    if (from >= creditReportMaxEntries) {
      throw new Error("Too many credit entries to report synchronously.");
    }
    const { data, error } = await admin
      .from("customer_credit_entries")
      .select("id, account_id, entry_type, amount, due_date, created_at")
      .eq("restaurant_id", restaurantId)
      // Stable order matching customer_credit_entries_account_created.
      .order("account_id", { ascending: true })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + creditReportPageSize - 1);
    if (error) throw new Error("Customer credit history could not be loaded.");
    const page = (data ?? []) as Array<
      Pick<CustomerCreditEntry, "account_id" | "entry_type" | "amount" | "due_date" | "created_at">
    >;
    for (const entry of page) {
      const list = entriesByAccount.get(entry.account_id) ?? [];
      list.push({
        amount: Number(entry.amount),
        created_at: entry.created_at,
        due_date: entry.due_date,
        entry_type: entry.entry_type
      });
      entriesByAccount.set(entry.account_id, list);
    }
    if (page.length < creditReportPageSize) break;
  }

  return accounts.map((account) => ({
    account: {
      customer_id: account.customer_id,
      is_enabled: account.is_enabled,
      credit_limit: Number(account.credit_limit),
      terms_days: Number(account.terms_days)
    },
    customer: customers.get(account.customer_id) ?? { name: "Unknown customer", phone: "" },
    entries: entriesByAccount.get(account.id) ?? []
  }));
}

export { localDateString as customerCreditLocalDateString };

const statementMaxEntries = 50_000;

/**
 * Full credit ledgers with bill details for statements: one customer
 * (customerId) or every credit account of the restaurant. Every query is
 * scoped by the session's restaurant_id (service-role client bypasses RLS).
 * Bill details are loaded only for charges inside the statement period;
 * earlier entries only feed the opening balance.
 */
export async function getCustomerCreditStatementInputs(
  restaurantId: string,
  options: { customerId?: string; startIso: string | null; endExclusiveIso: string }
): Promise<StatementInput[]> {
  const admin = getSupabaseAdmin();
  if (!admin) return [];

  let accountsQuery = admin
    .from("customer_credit_accounts")
    .select("id, customer_id, is_enabled, credit_limit, terms_days")
    .eq("restaurant_id", restaurantId);
  if (options.customerId) accountsQuery = accountsQuery.eq("customer_id", options.customerId);
  const accountsResult = await accountsQuery.limit(5000);
  if (accountsResult.error) {
    throw new Error("Customer credit accounts could not be loaded.");
  }
  const accounts = (accountsResult.data ?? []) as Array<
    Pick<CustomerCreditAccount, "id" | "customer_id" | "is_enabled" | "credit_limit" | "terms_days">
  >;
  if (accounts.length === 0) return [];

  const customers = new Map<string, { id: string; name: string; phone: string }>();
  const customerIds = accounts.map((account) => account.customer_id);
  for (let index = 0; index < customerIds.length; index += 200) {
    const { data, error } = await admin
      .from("customers")
      .select("id, name, phone")
      .eq("restaurant_id", restaurantId)
      .in("id", customerIds.slice(index, index + 200));
    if (error) throw new Error("Credit customers could not be loaded.");
    for (const row of (data ?? []) as Array<{ id: string; name: string; phone: string }>) {
      customers.set(row.id, row);
    }
  }

  type EntryRow = Omit<StatementEntry, "bill"> & { account_id: string };
  const entries: EntryRow[] = [];
  for (let from = 0; ; from += creditReportPageSize) {
    if (from >= statementMaxEntries) {
      throw new Error("Too many credit entries to build a statement.");
    }
    let query = admin
      .from("customer_credit_entries")
      .select("id, account_id, order_id, entry_type, amount, due_date, payment_method, note, created_at")
      .eq("restaurant_id", restaurantId)
      .lt("created_at", options.endExclusiveIso);
    if (options.customerId) query = query.eq("account_id", accounts[0].id);
    const { data, error } = await query
      .order("account_id", { ascending: true })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + creditReportPageSize - 1);
    if (error) throw new Error("Customer credit history could not be loaded.");
    const page = (data ?? []) as EntryRow[];
    entries.push(...page.map((entry) => ({ ...entry, amount: Number(entry.amount) })));
    if (page.length < creditReportPageSize) break;
  }

  const billIds = [
    ...new Set(
      entries
        .filter(
          (entry) =>
            entry.entry_type === "charge" &&
            entry.order_id &&
            (!options.startIso || entry.created_at >= options.startIso)
        )
        .map((entry) => entry.order_id as string)
    )
  ];
  const bills = new Map<string, StatementBill>();
  for (let index = 0; index < billIds.length; index += 200) {
    const { data, error } = await admin
      .from("orders")
      .select("id, items, total, created_at")
      .eq("restaurant_id", restaurantId)
      .in("id", billIds.slice(index, index + 200));
    if (error) throw new Error("Credit bills could not be loaded.");
    for (const row of (data ?? []) as StatementBill[]) {
      bills.set(row.id, { ...row, total: Number(row.total) });
    }
  }

  const entriesByAccount = new Map<string, StatementEntry[]>();
  for (const { account_id: accountId, ...entry } of entries) {
    const list = entriesByAccount.get(accountId) ?? [];
    list.push({ ...entry, bill: entry.order_id ? bills.get(entry.order_id) ?? null : null });
    entriesByAccount.set(accountId, list);
  }

  return accounts
    .map((account) => ({
      customer: customers.get(account.customer_id) ?? {
        id: account.customer_id,
        name: "Unknown customer",
        phone: ""
      },
      account: {
        is_enabled: account.is_enabled,
        credit_limit: Number(account.credit_limit),
        terms_days: Number(account.terms_days)
      },
      entries: entriesByAccount.get(account.id) ?? []
    }))
    .sort((first, second) => first.customer.name.localeCompare(second.customer.name));
}

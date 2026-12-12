import "server-only";

// Opt in through server configuration. Never include customer, order or payment identifiers.
export function recordOrderWork(
  restaurantId: string,
  operation: "progress" | "payment" | "prep" | "alerts",
  rows?: number
) {
  if (process.env.ORDER_WORKLOAD_LOGS !== "1") return;
  console.info(JSON.stringify({ event: "order_work", restaurantId, operation, rows }));
}

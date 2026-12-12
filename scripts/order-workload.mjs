// Stream one window of raw JSONL or provider logs containing JSON in "message".
import { createInterface } from "node:readline";

const rates = JSON.parse(process.env.ORDER_RATES_PER_1000 ?? "{}");
const operations = ["progress", "payment", "prep", "alerts"];
for (const key of Object.keys(rates)) {
  if (!operations.includes(key) || !Number.isFinite(rates[key]) || rates[key] < 0) {
    throw new Error("Expected non-negative per-1000 rates for known operations");
  }
}
const totals = new Map();
let skipped = 0;
for await (const line of createInterface({ input: process.stdin })) {
  let item;
  try {
    item = JSON.parse(line);
    if (typeof item?.message === "string") item = JSON.parse(item.message);
  } catch {
    skipped++;
    continue;
  }
  if (item?.event !== "order_work" || typeof item.restaurantId !== "string" ||
      !operations.includes(item.operation)) {
    skipped++;
    continue;
  }
  const row = totals.get(item.restaurantId) ?? {
    restaurantId: item.restaurantId, progress: 0, payment: 0, prep: 0, prepRows: 0, alerts: 0
  };
  row[item.operation]++;
  if (item.operation === "prep" && Number.isSafeInteger(item.rows) && item.rows >= 0) {
    row.prepRows += item.rows;
  }
  totals.set(item.restaurantId, row);
}
for (const row of totals.values()) {
  if (operations.every(key => Number.isFinite(rates[key]))) {
    row.estimatedCost = operations.reduce((sum, key) => sum + rates[key] * row[key], 0) / 1000;
  }
  console.log(JSON.stringify(row));
}
console.error(`Skipped ${skipped} unrelated or unreadable lines`);

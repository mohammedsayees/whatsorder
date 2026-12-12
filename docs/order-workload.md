# Measuring restaurant order traffic

Set server-only `ORDER_WORKLOAD_LOGS=1` to enable structured logs for a limited
measurement window. Leave unset to avoid extra log volume. Each record contains
a restaurant ID and an operation. Prep calculations also report event row count.
Restrict log access and retention to the operations team.

Export a single window of JSON lines, either raw records or provider records with
a JSON string in `message`. Run `node scripts/order-workload.mjs < window.jsonl`.
Each output line summarizes a restaurant.

- **progress** counts authorized tracking attempts. A normal poll issues two base
  Supabase requests. Rider lookups and legacy schema retries can add requests.
- **payment** counts authorized webhook-state polls, one database request each.
- **prep** counts successful history queries on cache fill or refresh.
  **prepRows** counts returned events.
- **alerts** counts authenticated dashboard alert-state requests.

For a cost estimate set `ORDER_RATES_PER_1000` to a JSON object with all four
operation names and nonnegative numeric costs per thousand operations in one
currency. Derive rates from actual provider telemetry and billing for comparable
traffic. Without all four rates the report omits cost. Treat the result as an
estimate for these operations only. It excludes fixed hosting, AI, messaging,
other routes and any missing or sampled logs. Compare equivalent windows and
normalize against completed orders from sales reports.

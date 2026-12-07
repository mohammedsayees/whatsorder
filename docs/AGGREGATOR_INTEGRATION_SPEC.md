# Delivery-app (aggregator) integration — technical spec

Status: **Parked (2026-12-07).** Waiting on provider replies (partner emails to Deliverect, UrbanPiper, Grubtech) and pricing. Revisit as a paid add-on for Growth+ plans; start with phases 1–2 only. Owner: TBD.

## 1. Goal

Talabat, Keeta, Noon Food, Careem, Deliveroo and Smiles orders arrive in the
WhatsOrder admin order queue, and staff run them from there. Restaurants then no
longer need a separate tablet for each delivery app.

In scope:

1. **Incoming orders.** Delivery-app orders are saved as WhatsOrder orders. They
   show up in the existing queue, ring the new-order alert, and print on the
   kitchen ticket.
2. **Status updates back to the app.** Staff actions (accept, preparing, ready,
   cancel) are sent back to the delivery app.
3. **Cancellations and changes from the app.** When the app cancels or changes an
   order, the WhatsOrder order is updated and staff are alerted.
4. **Menu and availability sync.** Menu, prices, item availability ("86") and
   store open/busy status are pushed from WhatsOrder to the apps.
5. **Shift reconciliation.** Delivery-app sales fill in the shift close
   automatically, replacing the manual marketplace entry for connected channels.

Out of scope for v1: rider tracking from the apps, promotions or discounts set up
in the apps, payouts and settlement reconciliation, and table/dine-in ordering
through the apps.

## 2. Approach: connect through a middleware provider

We connect to one **middleware provider** that is already certified with the
delivery apps. In their model WhatsOrder acts as the restaurant's POS/OMS.
Candidates are Deliverect, UrbanPiper and Grubtech; see the partner emails sent
on 2026-12-07.

**Deliverect is the reference provider for this spec.** Its POS API docs are
public: <https://developers.deliverect.com>. All provider-specific code sits
behind an adapter interface (§5), so UrbanPiper or a direct Talabat link can be
added later without changing the database or the UI.

```
Talabat ─┐                    ┌─────────────────────────────── WhatsOrder ───────────────────────────────┐
Keeta  ──┤                    │                                                                            │
Noon   ──┼─► Provider ──HMAC─►│ /api/integrations/[provider]/orders ─► adapter.normalize ─► RPC            │
Careem ──┤   (Deliverect)     │        │                                         create_aggregator_order_v1│
...    ──┘        ▲           │        └─► integration_events (raw inbox, dedupe)        │                 │
                  │           │                                                          ▼                 │
                  │           │                       orders (source='aggregator') ─► existing realtime    │
                  │           │                                                          │   queue, print  │
                  │           │  status change ─► trigger ─► integration_outbox ◄────────┘                 │
                  └───────────│◄── adapter.sendStatus ◄── outbox worker (inline + cron retry)             │
                              └────────────────────────────────────────────────────────────────────────────┘
```

All of this sits on the **staff/admin side**. Nothing is added to the
customer `/r/[slug]` bundle.

## 3. Existing code this builds on

| Area | Today | Change needed |
|---|---|---|
| `orders.source` | Check constraint allows `customer`, `staff`, `whatsapp_chat` (`20261113090000_whatsapp_chat_ordering_v1.sql`); helper in `src/lib/order-source.ts` | Add `aggregator` |
| Channels | `ShiftMarketplaceChannel` = `talabat \| noon \| smiles \| keeta \| deliveroo` (`src/lib/types.ts`), used for manual shift entry | Reuse as the channel type and add `careem` |
| Status changes | `transition_order_status_and_record_event` RPC + order events | Unchanged. An outbox trigger is added on top |
| Payment | `payment_method` enum (COD, card on delivery, UPI, customer credit, online) | Add **`Paid on Platform`** |
| Order items | `orders.items jsonb`, sizes via `src/lib/size-variants.ts`; no modifiers | Delivery-app items are mapped into the same shape (§6.3) |
| Webhook security pattern | `src/app/api/whatsapp/webhook/route.ts` (raw body, HMAC, bounded fan-out) | Same pattern |
| Cron | `vercel.json` + `src/app/api/cron/*` | New `integration-outbox` and `integration-retention` jobs |

## 4. Data model

One migration: `supabase/migrations/<next-ts>_aggregator_integrations.sql`. Per
the repo rules it is applied to production (`whatsorder-rehearsal`,
`xdfkgtopodubhjdrgxxm`) **before** the code that uses it is merged.

> `ALTER TYPE payment_method ADD VALUE` cannot be used inside the same
> transaction that adds it. Put it in its own migration file ahead of the main
> one: `<ts>_payment_method_paid_on_platform.sql`.

### 4.1 `integration_connections`

One row for each restaurant linked to a provider location.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | |
| `restaurant_id` | uuid not null → restaurants | the tenant |
| `provider` | text not null | check in (`deliverect`, `urbanpiper`, `grubtech`) |
| `external_location_id` | text not null | provider's location / store ID |
| `external_account_id` | text | provider account, if separate from location |
| `status` | text not null default `pending` | `pending` → `active` → `paused` / `disconnected` |
| `channels` | text[] not null default `{}` | channels enabled at this location, e.g. `{talabat,keeta}` |
| `auto_accept` | boolean not null default false | |
| `default_prep_minutes` | int not null default 15 | sent with accept |
| `last_menu_sync_at`, `last_menu_sync_error` | timestamptz, text | |
| `approved_by_user_id`, `approved_at` | uuid, timestamptz | super-admin who linked it (§8) |
| `created_at`, `updated_at` | timestamptz | |

`unique (provider, external_location_id)`; index on `restaurant_id`.

Secrets are **not** stored here. HMAC secrets and API credentials are kept per
provider in Vercel environment variables (§8).

### 4.2 `integration_events` — raw inbox

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | |
| `provider` | text not null | |
| `event_type` | text not null | `order.created`, `order.updated`, `order.cancelled`, `register`, `busy`, … |
| `dedupe_key` | text not null | provider order ID + event type + revision/hash |
| `connection_id` | uuid null → integration_connections | null if the location ID is not linked |
| `restaurant_id` | uuid null | copied from the connection (for RLS and support queries) |
| `payload` | jsonb | **contains customer details** — purged after 30 days (§8.4) |
| `status` | text not null default `received` | `received` / `processed` / `ignored` / `failed` |
| `error` | text | |
| `order_id` | uuid null → orders | |
| `received_at`, `processed_at` | timestamptz | |

`unique (provider, dedupe_key)` makes webhook retries no-ops.

### 4.3 `integration_outbox` — messages going back to the provider

| Column | Type | Notes |
|---|---|---|
| `id` | bigserial pk | |
| `restaurant_id` | uuid not null | |
| `connection_id` | uuid not null | |
| `kind` | text not null | `order_status`, `menu_push`, `item_availability`, `store_busy` |
| `order_id` | uuid null | |
| `body` | jsonb not null | provider-neutral message, e.g. `{status:"Accepted", prep_minutes:15}` |
| `dedupe_key` | text not null unique | e.g. `order_status:<order_id>:<status>` |
| `attempts` | int not null default 0 | |
| `next_attempt_at` | timestamptz not null default now() | exponential backoff, max 8 attempts |
| `sent_at`, `failed_at`, `last_error` | | |

### 4.4 New columns on `orders`

| Column | Type | Notes |
|---|---|---|
| `external_provider` | text null | `deliverect`, … |
| `external_channel` | text null | `talabat`, `keeta`, `noon`, `careem`, `deliveroo`, `smiles` |
| `external_order_id` | text null | provider's unique ID, used for idempotency |
| `external_display_id` | text null | short code the rider and staff use (e.g. Talabat `#A1B2`) |
| `external_delivered_by` | text null | `platform` (app rider) or `restaurant` (own delivery) |
| `external_pickup_at` | timestamptz null | rider ETA / requested pickup time |
| `external_price_mismatch` | boolean not null default false | §6.4 |

Plus:

- `orders_source_check` → `source in ('customer','staff','whatsapp_chat','aggregator')`
- `create unique index orders_external_unique on orders (restaurant_id, external_provider, external_order_id) where external_order_id is not null;`
- Check: `source = 'aggregator'` ⇔ `external_order_id is not null`.

### 4.5 Menu identifiers

Our `menu_items.id` (and size-variant IDs) **is** the PLU we send to the provider
on menu push, so no mapping table is needed. If a delivery-app item arrives with
an unknown PLU (renamed in the app, or a stale menu), the order is still accepted
with the app's item name and price, and the line is marked
`"unmapped": true` (§6.3).

### 4.6 RLS

All new tables have RLS enabled. Nothing is weakened: there are **no**
insert/update/delete policies for `authenticated` or `anon`, and every write
uses the service role.

- `integration_connections`: `select` for `is_restaurant_member(restaurant_id) or is_super_admin()`.
- `integration_events`, `integration_outbox`: `select` for `is_super_admin()`
  only, because the payloads contain customer details. Restaurant admins see
  errors through a server action that reads with the service role and removes
  customer fields.
- The new `orders` columns are covered by the existing tenant-scoped read
  policy on `orders`.

The migration ends with a self-check, like the P0-3 RLS migration: it fails if
any non-service-role write policy exists on the three new tables.

## 5. Provider adapter interface

`src/lib/integrations/types.ts`:

```ts
export type AggregatorProvider = "deliverect" | "urbanpiper" | "grubtech";
export type AggregatorChannel =
  | "talabat" | "keeta" | "noon" | "careem" | "deliveroo" | "smiles";

export type NormalizedOrder = {
  externalOrderId: string;
  externalDisplayId: string;
  externalLocationId: string;
  channel: AggregatorChannel;
  deliveredBy: "platform" | "restaurant";
  fulfilment: "delivery" | "takeaway";
  pickupAt: string | null;               // ISO
  customer: { name: string; phone: string | null; address: string | null; notes: string | null };
  items: Array<{
    plu: string | null; name: string; quantity: number;
    unitPrice: number; lineTotal: number; notes: string | null;
    subItems: Array<{ plu: string | null; name: string; quantity: number; unitPrice: number }>;
  }>;
  subtotal: number; deliveryFee: number; discountTotal: number; total: number;
  currency: "AED" | "INR";
  isPrepaid: boolean;                    // false = cash collected by an own-delivery driver
  raw: unknown;
};

export type InboundEvent =
  | { type: "order.created" | "order.updated"; order: NormalizedOrder; dedupeKey: string }
  | { type: "order.cancelled"; externalOrderId: string; externalLocationId: string; reason: string | null; dedupeKey: string }
  | { type: "register"; externalLocationId: string; externalAccountId: string | null; channels: AggregatorChannel[]; dedupeKey: string }
  | { type: "busy" | "ignored"; dedupeKey: string };

export interface AggregatorAdapter {
  provider: AggregatorProvider;
  /** Verify the signature over the exact raw body, using a constant-time comparison. */
  verify(rawBody: string, headers: Headers): boolean;
  parse(rawBody: string, path: string): InboundEvent;
  sendOrderStatus(conn: Connection, order: OrderRef, status: OrderStatus, opts: { prepMinutes?: number; reason?: string }): Promise<void>;
  pushMenu(conn: Connection, menu: MenuSnapshot): Promise<void>;
  setItemAvailability(conn: Connection, plus: string[], available: boolean): Promise<void>;
  setStoreBusy(conn: Connection, busy: boolean, minutes?: number): Promise<void>;
  /** Response body the provider expects from the register webhook. */
  registerResponse(baseUrl: string, conn: Connection): unknown;
}
```

Implementations live in `src/lib/integrations/deliverect.ts`, and later
`urbanpiper.ts` and so on. Adapters are pure mapping plus `fetch` calls, and are
unit-tested with saved sample payloads (`src/lib/integrations/__fixtures__/`).

## 6. Incoming order flow

### 6.1 Routes

`src/app/api/integrations/[provider]/[hook]/route.ts`, with `runtime = "nodejs"`:

| Hook | Deliverect meaning |
|---|---|
| `orders` | new / updated / cancelled order notification |
| `register` | POS registration when a location is linked in Deliverect |
| `menu` | menu/product sync request (if the provider pulls) |
| `busy` | busy-mode change made in the provider dashboard |

### 6.2 Request handling (`orders`)

1. `rawBody = await req.text()`. Reject bodies over **256 KB**.
2. `adapter.verify(rawBody, headers)` → **401** if the signature is wrong. Unlike
   the WhatsApp webhook, unsigned or pre-configuration requests are never accepted.
3. `adapter.parse` → `InboundEvent`.
4. Insert into `integration_events` with `on conflict (provider, dedupe_key) do nothing`.
   If it was a duplicate, return **200** with the previously stored result.
5. Find the connection by `(provider, externalLocationId)` with `status = 'active'`.
   If none is found, mark the event `ignored`, return **200**, and alert the
   super-admin.
   **The tenant comes only from this connection lookup. Any restaurant
   name or ID in the payload is ignored.**
6. `order.created` → call RPC `create_aggregator_order_v1` (§6.3) with the
   connection's `restaurant_id`.
7. If `auto_accept`, queue an outbox `order_status: Accepted` with
   `default_prep_minutes` and try to send it straight away (§7.2).
8. Mark the event `processed` and return **200** quickly. The provider expects a
   fast response (target p95 < 2 s); menu or other heavy work is never done here.

If the RPC fails, mark the event `failed` and return **5xx** so the provider
retries. The dedupe key makes a successful retry safe.

### 6.3 RPC `create_aggregator_order_v1`

`security definer`, `set search_path = public`, `revoke execute from public, anon, authenticated`;
`grant execute to service_role`. It mirrors the transactional style of
`create_order_with_customer_v6`, but:

- **Idempotent.** On a unique violation of `orders_external_unique`, it returns
  the existing order ID.
- **Customer data stays inside the app's own records.**
  - It does **not** upsert `customers` and does **not** link loyalty.
  - It sets `points_earned = 0`, `consent_marketing = false`, and
    `consent_order_processing = true` with `consent_timestamp = now()`, because
    processing is needed to fulfil a contract the customer made with the delivery app.
  - It writes the name, and the phone only if provided (often masked or a relay
    number), to `orders` only.
  - `customer_phone` is NOT NULL, so it stores the relay number or `''`.
- `whatsapp_message` (NOT NULL) gets a plain-text order summary for printing and
  receipts. No WhatsApp message is ever sent to the delivery-app customer.
- `payment_method = 'Paid on Platform'` when `isPrepaid`. Otherwise (own-delivery
  cash), `Cash on Delivery`.
- `fulfilment_type = 'delivery'`, or `'takeaway'` for app pickup orders. The
  `external_delivered_by` column tells the UI whether an app rider will collect it.
- `items` uses the **same JSON shape** the queue, print and report code already
  read. A PLU that maps to an item or size variant gets our item ID and name, plus
  `external_name`. An unmapped line keeps the app's name and price with
  `unmapped: true`. Sub-items or modifiers are stored as a `notes` line until the
  menu model supports modifiers.
- `shift_id` is assigned to the open shift the same way as other order paths.
- It records an order event with actor `integration:<provider>`, so the timeline
  shows who did what.

### 6.4 Pricing — the delivery app's price is the record

The repo rule "server-side order re-pricing" protects the **customer path**,
where the browser cannot be trusted. Here the order is authenticated by the
provider's HMAC, and the customer has already paid the app's price. So
`subtotal`, `delivery_fee` and `total` are stored **as received**.

We still re-price the mapped lines with `src/lib/order-pricing.ts` for
information. If the difference is more than AED 0.50 or 2 %,
`external_price_mismatch = true`, and the admin sees "menu out of sync — push
menu".

### 6.5 Cancellations and changes from the app

- `order.cancelled` → `transition_order_status_and_record_event(… 'Cancelled', actor 'integration:<provider>')`,
  regardless of the current state, and a loud alert in the queue: "Talabat
  cancelled #A1B2". No status is sent back to the app (§7.1).
- `order.updated` (items changed before acceptance; this is rare): replace
  `items` and totals if the order is still `New`. Otherwise record an event and
  alert staff without changing the order.

## 7. Outgoing: status, menu, availability

### 7.1 Status mapping (Deliverect)

Status codes below are from Deliverect's docs; **check them in the sandbox**.

| WhatsOrder `OrderStatus` | Sent to Deliverect | Notes |
|---|---|---|
| `New` | — | no status sent |
| `Accepted` | `20 ACCEPTED` + prep time | apps auto-reject if not accepted within their time limit (Talabat ≈ a few minutes); the queue shows a countdown |
| `Preparing` | `50 PREPARING` | |
| `Ready to Serve` | `70 READY_FOR_PICKUP` | triggers the app rider dispatch |
| `Out for Delivery` | `80 IN_DELIVERY` | only when `external_delivered_by = 'restaurant'`; for app-rider orders the button is hidden |
| `Completed` | `90 FINALIZED` | |
| `Cancelled` (staff) | `100 CANCEL` + reason | some apps limit cancellation by the restaurant after acceptance; the UI asks for a reason, and a rejected cancel shows as an error |
| `Cancelled` (by the app) | — | never sent back |

### 7.2 Outbox

- **Trigger** `orders_enqueue_integration_status` (after update of `status` on
  `orders`, when `source = 'aggregator'` and the change wasn't made by
  `integration:*`). It inserts `integration_outbox (kind='order_status')` with
  `on conflict (dedupe_key) do nothing`. Because it runs in the database, every
  path that changes status — dashboard, rider app, staff entry, bulk actions — is
  covered without touching each server action.
- **Fast path.** The status server actions call
  `flushOutboxForOrder(orderId)` after a successful transition (best-effort, 3 s
  timeout), so the app sees the change within seconds.
- **Slow path.** `GET /api/cron/integration-outbox` is protected with the existing
  cron secret, runs every minute in `vercel.json`, and claims due rows with
  `for update skip locked`. Backoff: 30 s, 1 m, 2 m, 5 m, 10 m, 30 m, 1 h, 2 h.
  After the last attempt the row is marked `failed_at`, and an admin banner says:
  "Talabat didn't receive 'Ready' for #A1B2 — update it in the Talabat app."

### 7.3 Menu and availability

- **Full menu push.** Triggered by "Sync menu" in Settings → Delivery apps, and
  automatically 2 minutes (debounced) after menu save actions in
  `src/app/admin/menu/*` once a connection is active. Builds a `MenuSnapshot`
  from categories, items, size variants, Arabic fields and images, then calls
  `adapter.pushMenu`. Large pushes run from the outbox worker, never inside a
  user request.
- **Item availability.** Toggling `menu_items.is_available` queues
  `item_availability` (fast path + outbox).
- **Store busy/closed.** `accepting_orders = false` or opening hours closed queues
  `store_busy`. A "Pause delivery apps for 30 min" button in the queue header
  sets busy without closing the WhatsOrder menu.
- **Price policy (decide per restaurant).** Many restaurants charge more in the
  apps to cover commission. v1 sends a `price_markup_percent` from the
  connection (default 0); per-item overrides come later.

## 8. Security and privacy

1. **Authentication.** HMAC over the raw body with a constant-time comparison.
   Secrets are kept per provider in Vercel environment variables
   (`DELIVERECT_WEBHOOK_SECRET`, `DELIVERECT_CLIENT_ID`, `DELIVERECT_CLIENT_SECRET`;
   the same pattern for other providers). Sandbox and production use separate
   secrets.
2. **Linking a restaurant.** A `register` call creates the connection as
   **`pending`**. A **super-admin** approves the mapping to a restaurant in
   `/super-admin` (they see the location name, location ID and channels) before
   it becomes `active`. A restaurant admin cannot link a location by typing an ID,
   which prevents one tenant from taking over another's orders.
3. **Tenant isolation.** Every query is scoped by the `restaurant_id` from the
   connection. The SQL tests (§10) include a cross-tenant test.
4. **Customer data and the UAE data-protection law (PDPL).** Delivery-app
   customers are the app's customers. Their details are stored only on the
   `orders` row and the 30-day `integration_events` payload. They are never
   copied into `customers`, never used for marketing or loyalty, and never sent a
   WhatsApp message. The daily `integration-retention` cron sets
   `integration_events.payload = null` after 30 days.
5. **Abuse limits.** 256 KB body cap, at most 50 orders per delivery, and a
   per-IP rate limit on unsigned requests using the existing limiter.

## 9. Admin UI (staff/admin side only)

| Where | Change |
|---|---|
| Order queue (`src/app/admin/orders`) | Source filter gains **Delivery apps**. The card shows a channel badge (Talabat/Keeta/…), `external_display_id`, an **"App rider"** or **"Own delivery"** tag, a pickup ETA, and an accept countdown while `New`. WhatsApp buttons are hidden for these orders. `Out for Delivery` is hidden for app-rider orders. Shows the price-mismatch and failed-sync banners. |
| Kitchen ticket / print (`src/lib/*print*`) | Header shows the channel and its code in large text, plus "PAID — app rider" or "COLLECT CASH". |
| Settings → **Delivery apps** (new tab, `requireRestaurantRole` admin) | Per connection: status, channels, auto-accept, prep minutes, markup %, Sync menu, last sync and error, a paged list of recent failures (customer details removed). |
| Super-admin | Approve or reject pending connections, see recent events and errors across tenants, replay a failed event. |
| Order detail | Timeline entries for app events and outbox results. |

Uses the existing realtime new-order alert, so no new alert path is needed.

## 10. Shift reconciliation and reports

- For channels in `integration_connections.channels`, the shift close
  **pre-fills** marketplace sales from `orders where source='aggregator' and
  status='Completed'` for that shift. The manual input for that channel becomes
  read-only and shows "auto (N orders)". This avoids counting the same sales
  twice with the existing manual entry in `src/lib/shift-reconciliation.ts`.
- `Paid on Platform` orders are excluded from expected cash. Own-delivery COD
  orders still count as cash.
- Reports: source breakdown gains "Delivery apps" per channel. The "Commission
  kept" card (`src/lib/commission.ts`) can use real order counts per channel.

## 11. Testing

- **Unit (vitest):** adapter `verify`, `parse` and the status mapping against
  fixtures (good and bad signatures, cancel, update, unknown PLU, own-delivery
  COD); the normalizer that builds the `items` JSON; outbox backoff; the
  price-mismatch threshold.
- **Route tests**, like `src/app/api/whatsapp/webhook/route.test.ts`: 401 on a bad
  signature, 200 no-op on a duplicate, `ignored` for an unknown location, 5xx →
  retry → a single order.
- **SQL tests** (`supabase/tests/aggregator_integrations.sql`, like
  `atomic_order_payments.sql`, rolls back):
  - the RPC is idempotent;
  - the RPC writes nothing to `customers` or loyalty;
  - the outbox trigger fires once per status and never for `integration:*` changes;
  - members of restaurant A cannot read B's connections;
  - `authenticated` cannot write to any new table.
- **Sandbox end-to-end:** the provider test location → a test order on each
  channel → accept, preparing, ready, complete, cancel → check each status in the
  provider dashboard.
- **Bundle:** `npm run check:bundle` passes with the budget unchanged for
  `/r/[slug]`.

## 12. Rollout

| Phase | Scope | Exit criteria |
|---|---|---|
| 0. Partner | Pick the provider (partner emails), get sandbox credentials, confirm UAE channel coverage and single-location pricing | Sandbox works; Talabat and Keeta confirmed |
| 1. Orders in, status out | Migrations, adapter, webhook routes, RPC, outbox, queue badge, print, super-admin approval. Manual accept only | 50 sandbox orders across channels with no duplicates or lost status |
| 2. Pilot | Chai Xpress on **one** channel, with the app tablet kept as a backup for 1 week | Order and status agreement with the tablet 100 % for 7 days |
| 3. Menu and availability | Menu push, item availability, busy/pause, markup | Tablet removed at the pilot |
| 4. Reports | Shift pre-fill, report breakdown, commission card | Shift close matches the app's payout report within AED 1 |
| 5. Scale | More channels and restaurants; second provider adapter if needed | — |

Each phase that changes the schema follows the repo order: migration → apply to
production Supabase (after confirming with the owner) → merge the code. Feature
flag: only restaurants with an `active` connection see any of this.

## 13. Open questions

1. Which provider (Deliverect / UrbanPiper / Grubtech), and does it cover
   **Talabat and Keeta** today?
2. Cost per location, and whether WhatsOrder can resell it (bundled into our plan).
3. Do the apps send the customer's phone number, or a masked/relay number? This
   affects calling the customer for own-delivery orders.
4. Accept time limit and cancellation rules per app (especially Talabat after
   acceptance).
5. Are app prices VAT-inclusive (UAE 5 %)? Our receipt and tax lines must match
   the app's invoice.
6. Modifiers and add-ons: the apps support them and our menu only has sizes. v1
   stores them as notes; is that enough for the pilot menu?
7. Own-delivery orders: do any pilot restaurants use their own drivers for app
   orders? If so, the `Out for Delivery` and rider-app flow applies.

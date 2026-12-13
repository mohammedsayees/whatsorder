# WhatsOrder WhatsApp Web connector

Persistent QR-linked transport for the WhatsOrder pilot. It is intentionally a
separate service because Vercel functions cannot hold a long-lived WhatsApp Web
socket.

## Required environment

- `WHATSORDER_APP_URL` — public WhatsOrder URL, for example `https://whatsorder.example`
- `WHATSORDER_CONNECTOR_SECRET` — at least 32 random bytes; use the same value as
  `WHATSAPP_WEB_CONNECTOR_SECRET` in the Next.js deployment
- `CONNECTOR_DATA_DIR` — persistent encrypted-at-rest volume path (default `/data/sessions`)
- `PORT` or `CONNECTOR_PORT` — defaults to `8080`

The Next.js deployment also needs:

- `WHATSAPP_WEB_CONNECTOR_URL` — public HTTPS URL of this service
- `WHATSAPP_WEB_CONNECTOR_SECRET` — the shared secret above
- `GEMINI_API_KEY` — required only when AI answers beyond deterministic greeting/menu intents
- optionally `WHATSAPP_AI_MODEL`

## Deployment requirements

Deploy the Dockerfile on a service that supports a persistent volume, one
always-on instance, HTTPS, and outbound internet access. Mount the volume at
`/data`. Do not run multiple connector replicas against the same session
directory.

WhatsApp Web credentials never enter Supabase or the browser. They remain in
the connector volume. App-to-connector and connector-to-app requests are signed
with a five-minute replay window.

Inbound customer messages the app cannot accept right away (deploys, outages,
maintenance) are kept in `<CONNECTOR_DATA_DIR>/.outbox` on the volume and
retried in order with backoff (1 s doubling to 5 min), including after a
restart. Messages older than 24 hours, or beyond 5,000 queued, are dropped
with a warning. The app de-duplicates on message id, so redelivery is safe.

## Reconnects

Dropped sockets are retried quickly (1 s doubling to 10 s, six times), then
every 5 minutes until WhatsApp accepts the session again; the dashboard is
told "disconnected" once and "connected" when it recovers. Stored credentials
are deleted only when WhatsApp logs the device out (401), on a multi-device
mismatch (411), or when the owner disconnects. Stream errors without a code,
which Baileys reports as 500 ("bad session"), are retried with the credentials
kept. A restart or redeploy keeps every session linked. A QR that expires
unscanned stops the session until the owner generates a new one.

This is an unofficial WhatsApp Web integration. A restaurant may need to scan a
new QR after logout or a WhatsApp-side session reset, and WhatsApp may restrict
unsupported automation. Keep the existing official Cloud API transport
available for restaurants requiring an officially supported connection.


## Staff checks and groups

- Every 5 minutes the connector POSTs the sessions it holds (signed, target
  `POST:/api/whatsapp-web/staff-check`) to the app, which sends "hasn't clocked
  in" alerts. The app re-checks each session against `whatsapp_integrations`.
- `POST /sessions/:id/groups` (signed, `{ restaurantId }`) lists the groups the
  linked number is in, so owners can pick a group for staff alerts.
- `/messages` accepts a phone number or a group id (`...@g.us`) as `to`.

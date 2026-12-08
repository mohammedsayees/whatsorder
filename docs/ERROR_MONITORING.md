# Error monitoring

Self-hosted: errors are stored in our own Supabase and shown at
**Super Admin → Errors**. No third-party SDK, no CSP change, and no added
JavaScript on the customer pages (`npm run check:bundle` is unchanged).

## Rollout

1. Apply `supabase/migrations/20270104090000_error_monitoring.sql` to the
   production project (`whatsorder-rehearsal`) **before** merging. It
   self-verifies (super-admin-only reads, no write policies, service-role-only
   RPC). Until it is applied the app keeps working: reports are dropped with a
   `WhatsOrder error monitoring unavailable` log line, and the Errors page says
   the migration is missing.
2. Optional: set `ERROR_ALERT_WEBHOOK_URL` in Vercel (Production) to a Slack,
   Discord or Google Chat incoming-webhook URL. Without it, errors are still
   recorded; only the alerts are skipped.
3. Check: open Super Admin → Errors after the deploy. The Overview has an
   **Open errors (24h)** card.

## What is captured

| Where | How | `source` / `kind` |
|---|---|---|
| Uncaught server errors (pages, route handlers, server actions, middleware) | `src/instrumentation.ts` (`onRequestError`) | `server` / `render`, `route`, `action`, `middleware` |
| Handled failures worth knowing about (order save failed, Stripe session failed) | `reportError()` from `src/lib/error-monitoring.ts` | `server` / e.g. `checkout.persist` |
| Browser render crashes | error boundaries → `window.__woReportError` | `client` / `boundary`, `global-boundary` |
| Uncaught browser errors and rejections from our own scripts | inline script in the root layout (`src/lib/client-error-script.ts`) | `client` / `window`, `unhandledrejection` |

Next.js control flow (`redirect()`, `notFound()`) is ignored. Browser errors
from extensions or third-party scripts are ignored. Server errors that also
reach a browser error boundary are recorded once (on the server).

To report a handled error from new code:

```ts
import { reportError } from "@/lib/error-monitoring";
after(() => reportError(error, { kind: "area.what-failed", path: "/admin/..." }));
```

## Privacy and limits

- Before storage, messages and stacks are scrubbed of phone numbers, emails,
  JWTs, `key=value` secrets and long tokens (`src/lib/error-monitoring-core.ts`).
  Paths keep the pathname only, with private-link tokens (`/rider/…`,
  `/staff/…`, `/feedback/…`, `/auth/wa/…`, group orders) replaced.
- Errors are grouped by source, kind, normalised message and top stack frame.
  Each group keeps a count, first and last seen, and one stack.
- Alerts: when a group is new, or when a resolved group comes back (at most
  one alert per group per hour).
- At most 300 new groups are created per hour; past that, new kinds are
  dropped while existing groups keep counting. Groups not seen for 90 days
  (30 days once resolved) are purged automatically.
- `/api/client-errors` only accepts same-origin posts of up to 8 KB, and a
  browser sends at most 5 reports per page load.
- Set `ERROR_MONITORING_DISABLED=true` to switch recording off.

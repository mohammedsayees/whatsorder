// Error monitoring: records scrubbed error groups in Supabase
// (public.app_error_groups via the service-role RPC record_app_error) and
// posts an alert to ERROR_ALERT_WEBHOOK_URL when an error is new or comes
// back after being resolved.
//
// Server code only (uses the service-role client). Deliberately not marked
// "server-only": instrumentation.ts imports it, and that bundle is built
// without the react-server condition the marker needs.
//
// Self-hosted on purpose: no third-party SDK in the customer bundle, no CSP
// change, and error text (scrubbed anyway) stays in our own database.
//
// Every function here swallows its own failures: reporting an error must
// never cause one.

import {
  alertText,
  fingerprintFor,
  scrubAppError,
  type AppErrorInput,
  type ScrubbedAppError
} from "@/lib/error-monitoring-core";
import { getSupabaseAdmin } from "@/lib/supabase";

export type { AppErrorInput } from "@/lib/error-monitoring-core";

type RecordResult = { group_id: string; is_new: boolean; should_alert: boolean };

function environmentName(): string | null {
  return process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? null;
}

// Same resolution as lib/public-app-url.ts, which is "server-only" and so
// can't be imported here.
function appUrl(): string | null {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (configured) return configured;
  const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
  return vercelUrl ? `https://${vercelUrl}` : null;
}

function releaseName(): string | null {
  return process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? null;
}

/** Off in tests and when explicitly disabled. */
function monitoringEnabled(): boolean {
  if (process.env.ERROR_MONITORING_DISABLED === "true") {
    return false;
  }
  return process.env.NODE_ENV !== "test" && process.env.VITEST !== "true";
}

async function sendAlert(error: ScrubbedAppError, isNew: boolean): Promise<void> {
  const webhook = process.env.ERROR_ALERT_WEBHOOK_URL;
  if (!webhook || !/^https:\/\//i.test(webhook)) {
    return;
  }
  const text = alertText(error, {
    isNew,
    environment: environmentName(),
    appUrl: appUrl()
  });
  try {
    await fetch(webhook, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // `text` for Slack/Google Chat, `content` for Discord.
      body: JSON.stringify({ text, content: text }),
      signal: AbortSignal.timeout(3000)
    });
  } catch (alertError) {
    console.error("WhatsOrder error alert failed", {
      message: alertError instanceof Error ? alertError.message : String(alertError)
    });
  }
}

/** Record one error. Resolves once stored (and alerted, if needed); never throws. */
export async function recordAppError(input: AppErrorInput): Promise<void> {
  if (!monitoringEnabled()) {
    return;
  }
  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      return;
    }
    const scrubbed = scrubAppError(input);
    const fingerprint = await fingerprintFor(scrubbed);
    const { data, error } = await supabase.rpc("record_app_error", {
      p_fingerprint: fingerprint,
      p_source: scrubbed.source,
      p_kind: scrubbed.kind,
      p_message: scrubbed.message,
      p_stack: scrubbed.stack,
      p_path: scrubbed.path,
      p_route: scrubbed.route,
      p_digest: scrubbed.digest,
      p_environment: environmentName(),
      p_release: releaseName()
    });
    if (error) {
      // Missing migration (PGRST202) or DB down: fall back to the log only.
      console.error("WhatsOrder error monitoring unavailable", { code: error.code });
      return;
    }
    const row = (Array.isArray(data) ? data[0] : data) as RecordResult | null | undefined;
    if (row?.should_alert) {
      await sendAlert(scrubbed, row.is_new);
    }
  } catch (monitorError) {
    console.error("WhatsOrder error monitoring failed", {
      message: monitorError instanceof Error ? monitorError.message : String(monitorError)
    });
  }
}

/**
 * For caught errors that are handled (the user sees a friendly message) but
 * still mean something broke. Use in catch blocks next to console.error:
 *
 *   reportError(error, { kind: "checkout.persist", path: `/r/${slug}/checkout` });
 */
export async function reportError(
  error: unknown,
  context: { kind: string; path?: string | null }
): Promise<void> {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error !== null && "message" in error
        ? String((error as { message: unknown }).message)
        : String(error);
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code: unknown }).code)
      : null;
  await recordAppError({
    source: "server",
    kind: context.kind,
    message: code ? `[${code}] ${message}` : message,
    stack: error instanceof Error ? error.stack : null,
    path: context.path ?? null,
    route: null
  });
}

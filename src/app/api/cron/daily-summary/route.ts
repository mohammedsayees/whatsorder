import { runStaffSummaries } from "@/lib/staff-summary";
import { NextResponse } from "next/server";

import { runDailySummary } from "@/lib/daily-summary/run";
import { deleteOldStaffAlerts } from "@/lib/staff-team-alerts-data";

// Daily Insight Job (BOH). Triggered by the Vercel cron schedule in vercel.json:
// - ?job=coach at 08:00 UTC = 12:00 GST, with catch-up runs at 08:20 and
//   08:40 UTC: a run stops starting new restaurants after ~200 s, and later
//   runs claim only the restaurants not yet summarised for the day (claims are
//   idempotent). Noon, not early morning, so late-closing business days are
//   closed and their delivery-app and no-bill sales are entered first.
// - ?job=staff at 03:00 UTC = 07:00 GST, with catch-up runs at 07:20 and 07:40 GST.
//   It also deletes team alerts older than 48 hours.
// With no job parameter both run (manual / operator use). Guarded by
// CRON_SECRET so only the scheduler (or an operator holding the secret) can
// run it. Fails closed if the secret is unset.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
// Batch over all cafés + a model call each can exceed the default 10s budget.
export const maxDuration = 300;

function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return false;
  }
  const header = request.headers.get("authorization");
  return header === `Bearer ${secret}`;
}

async function handle(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const job = new URL(request.url).searchParams.get("job");
  const runCoach = job !== "staff";
  const runStaff = job !== "coach";

  try {
    const [summary] = await Promise.all([
      runCoach ? runDailySummary() : Promise.resolve(null),
      runStaff
        ? runStaffSummaries().catch(() => console.error("Staff summary queue unavailable"))
        : Promise.resolve(),
      runStaff
        ? deleteOldStaffAlerts().catch(() => console.error("Team alert clean-up failed"))
        : Promise.resolve()
    ]);
    return NextResponse.json({ ok: true, summary });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Daily summary cron failed.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handle(request);
}

// Vercel cron uses GET; POST is accepted for manual operator triggers.
export async function POST(request: Request) {
  return handle(request);
}

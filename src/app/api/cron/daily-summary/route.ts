import { runStaffSummaries } from "@/lib/staff-summary";
import { NextResponse } from "next/server";

import { runDailySummary } from "@/lib/daily-summary/run";

// Daily Insight Job (BOH). Triggered by the Vercel cron schedule in vercel.json
// at 03:00 UTC = 07:00 GST, with catch-up runs at 03:20 and 03:40 UTC: a run
// stops starting new restaurants after ~200 s, and later runs claim only the
// restaurants not yet summarised for the day (claims are idempotent). Guarded by CRON_SECRET so only the scheduler (or an
// operator holding the secret) can run it. Fails closed if the secret is unset.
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

  try {
    const [summary] = await Promise.all([
      runDailySummary(),
      runStaffSummaries().catch(() => console.error("Staff summary queue unavailable"))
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

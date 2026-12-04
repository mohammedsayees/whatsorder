import { NextResponse } from "next/server";
import { runEatsDailyMaintenance } from "@/lib/eats-admin-data";

// WhatsOrder Eats daily maintenance: re-run every opted-in listing's checks
// (pending <-> live) and apply auto-pause. New Eats orders also trigger the
// auto-pause check, so this is the safety net. Guarded by CRON_SECRET like the
// other crons; fails closed if the secret is unset.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return false;
  }
  return request.headers.get("authorization") === `Bearer ${secret}`;
}

async function handle(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await runEatsDailyMaintenance();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("WhatsOrder Eats maintenance failed", { error: String(error) });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handle(request);
}

// Vercel cron uses GET; POST is accepted for manual operator triggers.
export async function POST(request: Request) {
  return handle(request);
}

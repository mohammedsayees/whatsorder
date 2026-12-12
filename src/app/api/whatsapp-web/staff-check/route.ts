import { NextRequest, NextResponse } from "next/server";
import { posAllowed } from "@/lib/plan-gates";
import { runChecklistOwnerCheck } from "@/lib/staff-checklist-data";
import { runNoShowCheck } from "@/lib/staff-no-show";
import { runShiftReminders } from "@/lib/staff-shift-reminders";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  CONNECTOR_SIGNATURE_HEADER,
  CONNECTOR_TIMESTAMP_HEADER,
  verifyConnectorPayload
} from "@/lib/whatsapp-web-signing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_SESSIONS = 200;

/**
 * Called every few minutes by the WhatsApp Web connector (signed) with the
 * sessions it holds. Runs the staff no-show check, the shift reminders and the
 * "nobody owns this checklist today" alerts for
 * each restaurant whose WhatsApp Web connection is active and matches the
 * session.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const rawBody = await req.text();
  if (
    !verifyConnectorPayload({
      body: rawBody,
      timestamp: req.headers.get(CONNECTOR_TIMESTAMP_HEADER),
      signature: req.headers.get(CONNECTOR_SIGNATURE_HEADER),
      secret: process.env.WHATSAPP_WEB_CONNECTOR_SECRET,
      target: "POST:/api/whatsapp-web/staff-check"
    })
  ) {
    return new NextResponse("Invalid connector signature", { status: 401 });
  }

  let payload: { sessions?: unknown };
  try {
    payload = JSON.parse(rawBody) as { sessions?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
  const sessions = (Array.isArray(payload.sessions) ? payload.sessions : [])
    .filter(
      (item): item is { sessionId: string; restaurantId: string } =>
        Boolean(item) &&
        typeof (item as { sessionId?: unknown }).sessionId === "string" &&
        typeof (item as { restaurantId?: unknown }).restaurantId === "string"
    )
    .slice(0, MAX_SESSIONS);
  if (sessions.length === 0) {
    return NextResponse.json({ ok: true, checked: 0, alerted: 0, reminded: 0, checklistAlerts: 0 });
  }

  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ ok: false, error: "Database unavailable" }, { status: 503 });

  const { data: integrations, error } = await admin
    .from("whatsapp_integrations")
    .select("restaurant_id, connector_session_id")
    .eq("provider", "whatsapp_web")
    .eq("status", "active")
    .in(
      "restaurant_id",
      [...new Set(sessions.map((session) => session.restaurantId))]
    );
  if (error) return NextResponse.json({ ok: false, error: "Lookup failed" }, { status: 503 });

  const valid = new Set(
    (integrations ?? []).map((row) => `${row.restaurant_id as string}|${row.connector_session_id as string}`)
  );
  const restaurantIds = [
    ...new Set(
      sessions
        .filter((session) => valid.has(`${session.restaurantId}|${session.sessionId}`))
        .map((session) => session.restaurantId)
    )
  ];

  const nowIso = new Date().toISOString();
  let checked = 0;
  let alerted = 0;
  let reminded = 0;
  let checklistAlerts = 0;
  for (const restaurantId of restaurantIds) {
    try {
      if (!(await posAllowed(restaurantId))) continue;
    } catch (gateError) {
      console.error("WhatsOrder staff check plan lookup failed", gateError instanceof Error ? gateError.message : "unknown");
      continue;
    }
    let ok = true;
    try {
      const result = await runNoShowCheck(restaurantId, nowIso);
      alerted += result.alerted;
    } catch (checkError) {
      ok = false;
      console.error(
        "WhatsOrder staff no-show check failed",
        checkError instanceof Error ? checkError.message : "unknown"
      );
    }
    try {
      const result = await runShiftReminders(restaurantId, nowIso);
      reminded += result.reminded;
    } catch (reminderError) {
      ok = false;
      console.error(
        "WhatsOrder staff shift reminders failed",
        reminderError instanceof Error ? reminderError.message : "unknown"
      );
    }
    try {
      const result = await runChecklistOwnerCheck(restaurantId, nowIso);
      checklistAlerts += result.alerted + result.reminded;
    } catch (checklistError) {
      ok = false;
      console.error(
        "WhatsOrder checklist owner check failed",
        checklistError instanceof Error ? checklistError.message : "unknown"
      );
    }
    if (ok) checked += 1;
  }
  return NextResponse.json({ ok: true, checked, alerted, reminded, checklistAlerts });
}

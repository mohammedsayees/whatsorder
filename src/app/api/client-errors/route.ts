import { NextResponse } from "next/server";

import { recordAppError } from "@/lib/error-monitoring";
import { parseClientErrorReport } from "@/lib/client-error-report-parse";

// Receives browser error reports (navigator.sendBeacon from
// src/lib/client-error-report.ts). Public by necessity, so: same-origin only,
// small bodies only, every field bounded and scrubbed, and the database caps
// how many new error groups can be created per hour (record_app_error).
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BODY_BYTES = 8 * 1024;

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) {
    // sendBeacon always sends Origin on cross-site and same-site POSTs in
    // current browsers; a missing one is not a browser report.
    return false;
  }
  try {
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    return Boolean(host) && new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return new NextResponse(null, { status: 403 });
  }
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (declaredLength > MAX_BODY_BYTES) {
    return new NextResponse(null, { status: 413 });
  }
  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) {
    return new NextResponse(null, { status: 413 });
  }
  const report = parseClientErrorReport(body);
  if (!report) {
    return new NextResponse(null, { status: 400 });
  }
  await recordAppError({ source: "client", ...report });
  return new NextResponse(null, { status: 204 });
}

import { NextResponse } from "next/server";

import { STAFF_DOCUMENT_FILE_RETENTION_DAYS } from "@/lib/staff";
import { STAFF_DOCUMENT_BUCKET } from "@/lib/staff-document-upload";
import { getSupabaseAdmin } from "@/lib/supabase";

// Staff document retention: delete scans (photos/PDFs of IDs, passports…) of
// staff whose last working day is more than STAFF_DOCUMENT_FILE_RETENTION_DAYS
// ago. The document records (type, number, dates) stay; only the files go.
// Guarded by CRON_SECRET like the other crons; fails closed if it is unset.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const BATCH_SIZE = 200;
const MAX_BATCHES = 5;

type Row = { id: string; restaurant_id: string; staff_id: string; document_id: string; storage_path: string };

function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}

async function handle(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: "Supabase is not configured." }, { status: 500 });
  }

  let deleted = 0;
  let skipped = 0;
  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const { data, error } = await supabase.rpc("staff_document_files_past_retention", {
      retention_days: STAFF_DOCUMENT_FILE_RETENTION_DAYS,
      max_rows: BATCH_SIZE
    });
    if (error) {
      console.error("WhatsOrder staff document retention failed", { code: error.code });
      return NextResponse.json({ ok: false, error: "Retention lookup failed.", deleted }, { status: 500 });
    }
    const rows = (data ?? []) as Row[];
    // Never remove an object outside the row's own restaurant/staff prefix.
    const valid = rows.filter((row) =>
      row.storage_path?.startsWith(`${row.restaurant_id}/${row.staff_id}/${row.document_id}/`)
    );
    skipped += rows.length - valid.length;
    if (valid.length === 0) break;

    const { error: removeError } = await supabase.storage
      .from(STAFF_DOCUMENT_BUCKET)
      .remove(valid.map((row) => row.storage_path));
    if (removeError) {
      console.error("WhatsOrder staff document retention: object removal failed", { message: removeError.message });
      return NextResponse.json({ ok: false, error: "Object removal failed.", deleted }, { status: 500 });
    }
    const { error: deleteError } = await supabase
      .from("staff_document_files")
      .delete()
      .in("id", valid.map((row) => row.id));
    if (deleteError) {
      console.error("WhatsOrder staff document retention: row delete failed", { code: deleteError.code });
      return NextResponse.json({ ok: false, error: "Row delete failed.", deleted }, { status: 500 });
    }
    const { error: logError } = await supabase.from("staff_document_file_events").insert(
      valid.map((row) => ({
        restaurant_id: row.restaurant_id,
        staff_id: row.staff_id,
        document_id: row.document_id,
        file_id: row.id,
        action: "retention_deleted",
        actor_user_id: null
      }))
    );
    if (logError) console.error("WhatsOrder staff document retention: log failed", { code: logError.code });
    deleted += valid.length;
    if (rows.length < BATCH_SIZE) break;
  }

  return NextResponse.json({ ok: true, deleted, skipped });
}

export async function GET(request: Request) {
  return handle(request);
}

// Vercel cron uses GET; POST is accepted for manual operator triggers.
export async function POST(request: Request) {
  return handle(request);
}

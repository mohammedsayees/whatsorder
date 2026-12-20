import { NextResponse } from "next/server";
import { STAFF_DOCUMENT_FILE_ROLES } from "@/lib/staff";
import { STAFF_DOCUMENT_BUCKET } from "@/lib/staff-document-upload";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";

// Opens a document a staff member sent for review, for an owner: role and
// tenant check, the view is logged first (no log, no file), then a signed URL
// that expires after a minute. Only uploads still waiting have a file here;
// approved ones are opened as document scans.

export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIGNED_URL_SECONDS = 60;

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex"
};

function plain(status: number, text: string) {
  return new NextResponse(text, { status, headers: privateHeaders });
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; submissionId: string }> }
) {
  const session = await requireRestaurantRole([...STAFF_DOCUMENT_FILE_ROLES], { area: "staff" });
  const { id: staffId, submissionId } = await params;
  if (!UUID_PATTERN.test(staffId) || !UUID_PATTERN.test(submissionId)) return plain(404, "Not found");

  const admin = getSupabaseAdmin();
  if (!admin) return plain(503, "Unavailable");

  const { data, error } = await admin
    .from("staff_document_submissions")
    .select("id,storage_path")
    .eq("id", submissionId)
    .eq("staff_id", staffId)
    .eq("restaurant_id", session.restaurantId)
    .eq("status", "pending")
    .maybeSingle();
  if (error) return plain(503, "Unavailable");
  const submission = data as { id: string; storage_path: string } | null;
  if (!submission || !submission.storage_path.startsWith(`${session.restaurantId}/${staffId}/submissions/`)) {
    return plain(404, "Not found");
  }

  const { error: logError } = await admin.from("staff_document_file_events").insert({
    restaurant_id: session.restaurantId,
    staff_id: staffId,
    submission_id: submission.id,
    action: "submission_viewed",
    actor_user_id: session.userId
  });
  if (logError) return plain(503, "Unavailable");

  const { data: signed, error: signError } = await admin.storage
    .from(STAFF_DOCUMENT_BUCKET)
    .createSignedUrl(submission.storage_path, SIGNED_URL_SECONDS);
  if (signError || !signed?.signedUrl) return plain(503, "Unavailable");

  return NextResponse.redirect(signed.signedUrl, { status: 303, headers: privateHeaders });
}

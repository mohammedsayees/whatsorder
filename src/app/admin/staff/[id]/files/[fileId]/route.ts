import { NextResponse } from "next/server";
import { STAFF_DOCUMENT_FILE_ROLES } from "@/lib/staff";
import { STAFF_DOCUMENT_BUCKET } from "@/lib/staff-document-upload";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";

// Opens one private staff document scan for an owner: checks the role and
// tenant, writes the access log (no log, no file), then redirects to a
// signed URL that expires after a minute. Nothing here is cacheable.

export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIGNED_URL_SECONDS = 60;

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex"
};

function notFound() {
  return new NextResponse("Not found", { status: 404, headers: privateHeaders });
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; fileId: string }> }
) {
  const session = await requireRestaurantRole([...STAFF_DOCUMENT_FILE_ROLES], { area: "staff" });
  const { id: staffId, fileId } = await params;
  if (!UUID_PATTERN.test(staffId) || !UUID_PATTERN.test(fileId)) return notFound();

  const admin = getSupabaseAdmin();
  if (!admin) return new NextResponse("Unavailable", { status: 503, headers: privateHeaders });

  const { data, error } = await admin
    .from("staff_document_files")
    .select("id,document_id,storage_path")
    .eq("id", fileId)
    .eq("staff_id", staffId)
    .eq("restaurant_id", session.restaurantId)
    .maybeSingle();
  if (error) return new NextResponse("Unavailable", { status: 503, headers: privateHeaders });
  const file = data as { id: string; document_id: string; storage_path: string } | null;
  if (!file || !file.storage_path.startsWith(`${session.restaurantId}/${staffId}/`)) return notFound();

  const { error: logError } = await admin.from("staff_document_file_events").insert({
    restaurant_id: session.restaurantId,
    staff_id: staffId,
    document_id: file.document_id,
    file_id: file.id,
    action: "viewed",
    actor_user_id: session.userId
  });
  if (logError) return new NextResponse("Unavailable", { status: 503, headers: privateHeaders });

  const { data: signed, error: signError } = await admin.storage
    .from(STAFF_DOCUMENT_BUCKET)
    .createSignedUrl(file.storage_path, SIGNED_URL_SECONDS);
  if (signError || !signed?.signedUrl) {
    return new NextResponse("Unavailable", { status: 503, headers: privateHeaders });
  }

  return NextResponse.redirect(signed.signedUrl, { status: 303, headers: privateHeaders });
}

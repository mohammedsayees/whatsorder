import Link from "next/link";
import { Plane } from "lucide-react";
import { getSupabaseAdmin } from "@/lib/supabase";

/** Dashboard notice when staff leave requests are waiting for approval. */
export async function StaffLeaveNotice({ restaurantId }: { restaurantId: string }) {
  const admin = getSupabaseAdmin();
  if (!admin) return null;
  const { count, error } = await admin
    .from("staff_leave_requests")
    .select("id", { count: "exact", head: true })
    .eq("restaurant_id", restaurantId)
    .eq("status", "pending");
  if (error || !count) return null;
  return (
    <Link
      className="focus-ring mt-5 flex items-center justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm font-bold text-sky-900"
      href="/admin/staff/leave"
    >
      <span className="flex items-center gap-2">
        <Plane size={18} />
        {count === 1 ? "1 leave request" : `${count} leave requests`} waiting for approval
      </span>
      <span className="underline">Review</span>
    </Link>
  );
}

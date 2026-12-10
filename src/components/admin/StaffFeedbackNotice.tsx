import Link from "next/link";
import { MessageSquareText } from "lucide-react";
import { canViewStaffSalaries } from "@/lib/staff";
import { countNewFeedback } from "@/lib/staff-feedback-data";

/** Dashboard notice when staff messages are waiting. Managers don't count owner-only ones. */
export async function StaffFeedbackNotice({ restaurantId, role }: { restaurantId: string; role: string }) {
  let count = 0;
  try {
    count = await countNewFeedback(restaurantId, canViewStaffSalaries(role));
  } catch {
    return null;
  }
  if (!count) return null;
  return (
    <Link
      className="focus-ring mt-5 flex items-center justify-between gap-3 rounded-lg border border-violet-200 bg-violet-50 px-4 py-3 text-sm font-bold text-violet-900"
      href="/admin/staff/feedback"
    >
      <span className="flex items-center gap-2">
        <MessageSquareText size={18} />
        {count === 1 ? "1 new staff message" : `${count} new staff messages`}
      </span>
      <span className="underline">Review</span>
    </Link>
  );
}

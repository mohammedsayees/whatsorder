import Link from "next/link";
import { FileWarning } from "lucide-react";
import { getStaffDocumentAlerts } from "@/lib/staff-data";
import type { RestaurantLocalization } from "@/lib/types";

/** Dashboard notice when staff documents are expired or expire within 30 days. */
export async function StaffDocumentNotice({
  restaurant
}: {
  restaurant: Partial<RestaurantLocalization> & { id: string };
}) {
  let alerts: Awaited<ReturnType<typeof getStaffDocumentAlerts>> = [];
  try {
    alerts = await getStaffDocumentAlerts(restaurant);
  } catch {
    return null;
  }
  if (alerts.length === 0) return null;

  const expired = alerts.filter((alert) => alert.state === "expired").length;
  const expiring = alerts.length - expired;
  const parts = [
    expired ? `${expired} expired` : null,
    expiring ? `${expiring} expiring within 30 days` : null
  ].filter(Boolean);

  return (
    <Link
      className={`focus-ring mt-5 flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm font-bold ${
        expired ? "border-rose-200 bg-rose-50 text-rose-800" : "border-amber-200 bg-amber-50 text-amber-900"
      }`}
      href="/admin/staff#documents"
    >
      <span className="flex items-center gap-2">
        <FileWarning size={18} />
        Staff documents: {parts.join(", ")}
      </span>
      <span className="underline">Review</span>
    </Link>
  );
}

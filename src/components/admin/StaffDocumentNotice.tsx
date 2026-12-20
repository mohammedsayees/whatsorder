import Link from "next/link";
import { FileWarning } from "lucide-react";
import { documentExpiryStageLabel, isUrgentStage, type DocumentExpiryStage } from "@/lib/staff";
import { getStaffDocumentAlerts } from "@/lib/staff-data";
import type { RestaurantLocalization } from "@/lib/types";

const STAGE_ORDER: DocumentExpiryStage[] = ["expired", 7, 30, 60];

/** Dashboard notice when staff documents are expired or expire within 60 days, by reminder stage. */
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

  const urgent = alerts.some((alert) => isUrgentStage(alert.stage));
  const parts = STAGE_ORDER.map((stage) => {
    const count = alerts.filter((alert) => alert.stage === stage).length;
    if (!count) return null;
    return stage === "expired" ? `${count} expired` : `${count} ${documentExpiryStageLabel(stage).toLowerCase()}`;
  }).filter(Boolean);

  return (
    <Link
      className={`focus-ring mt-5 flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm font-bold ${
        urgent ? "border-rose-200 bg-rose-50 text-rose-800" : "border-amber-200 bg-amber-50 text-amber-900"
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

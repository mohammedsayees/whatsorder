import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PrintButton } from "@/components/staff/PrintButton";
import { PayslipView } from "@/components/staff/PayslipView";
import { getReleasedPayslipsForStaff } from "@/lib/staff-payroll-data";
import { STAFF_DEVICE_COOKIE, getStaffPortalView } from "@/lib/staff-portal-data";

// A staff member's own finalised payslip, only on the phone their link is locked to.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My payslip",
  robots: { index: false, follow: false }
};

export default async function StaffPayslipPage({
  params
}: {
  params: Promise<{ token: string; payslipId: string }>;
}) {
  const { token, payslipId } = await params;
  const jar = await cookies();
  let view: Awaited<ReturnType<typeof getStaffPortalView>> = null;
  try {
    view = await getStaffPortalView(token, jar.get(STAFF_DEVICE_COOKIE)?.value);
  } catch {
    view = null;
  }
  if (!view || view.access !== "this_device") notFound();

  const released = await getReleasedPayslipsForStaff(view.restaurant.id, view.staff.id);
  const entry = released.find((item) => item.payslip.id === payslipId);
  if (!entry) notFound();

  return (
    <main className="mx-auto max-w-2xl px-5 py-8">
      <div className="flex items-center justify-between gap-2 print:hidden">
        <Link className="focus-ring inline-flex items-center gap-1 rounded text-sm font-bold text-leaf" href={`/staff/${token}`}>
          <ArrowLeft size={16} /> My staff page
        </Link>
        <PrintButton />
      </div>
      <div className="mt-4">
        <PayslipView payslip={entry.payslip} restaurant={view.restaurant} run={entry.run} />
      </div>
    </main>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AddStaffForm } from "@/components/admin/StaffForms";
import { STAFF_MANAGEMENT_ROLES } from "@/lib/staff";
import { staffToday } from "@/lib/staff-data";
import { requireRestaurantRole } from "@/lib/super-admin-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Add staff member" };

export default async function AddStaffPage() {
  const session = await requireRestaurantRole([...STAFF_MANAGEMENT_ROLES], { area: "staff" });
  const today = staffToday(session.restaurant);

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 pb-28 sm:px-6 lg:px-8">
      <Link className="focus-ring inline-flex items-center gap-1 rounded text-sm font-bold text-leaf" href="/admin/staff">
        <ArrowLeft size={16} /> Staff
      </Link>
      <h1 className="mt-2 text-3xl font-black">Add staff member</h1>
      <p className="mt-2 text-sm text-stone-600">
        Staff don&apos;t need a dashboard login. After adding them you can send their private link on WhatsApp.
      </p>
      <section className="mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
        <AddStaffForm defaultJoiningDate={today} />
      </section>
    </main>
  );
}

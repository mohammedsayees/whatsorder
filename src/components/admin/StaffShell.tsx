import Link from "next/link";
import { logoutRestaurantAdminAction } from "@/app/admin-login/actions";
import { OfflinePosGuard } from "@/components/admin/OfflinePosGuard";
import { STAFF_BILLING, STAFF_CONNECTION, STAFF_HOME } from "@/lib/staff-product";

export function StaffShell({ name, owner, children }: {
  name: string; owner: boolean; children: React.ReactNode
}) {
  return (
    <div className="min-h-screen bg-stone-50 text-ink">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6 lg:px-8">
          <Link href={STAFF_HOME} className="font-black text-leaf">WhatsOrder Staff
            <span className="block text-sm text-stone-600">{name}</span>
          </Link>
          <nav aria-label="Staff workspace" className="flex flex-wrap items-center gap-4 text-sm font-bold">
            <Link href={STAFF_HOME}>Team</Link>
            {owner && <Link href={STAFF_CONNECTION}>WhatsApp</Link>}
            {owner && <Link href={STAFF_BILLING}>Billing</Link>}
            <form action={logoutRestaurantAdminAction}><button type="submit">Sign out</button></form>
          </nav>
        </div>
      </header>
      {/* No POS here: drop a menu saved by an earlier login on this device. */}
      <OfflinePosGuard />
      {children}
    </div>
  );
}

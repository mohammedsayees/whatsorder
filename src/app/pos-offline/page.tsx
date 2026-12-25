import type { Metadata } from "next";
import { OfflinePos } from "@/components/admin/OfflinePos";

// Static and data-free on purpose: every POS stores a copy of this page and
// /dashboard-sw.js shows it when the dashboard can't be reached. The menu comes
// from the device (lib/offline-pos.ts), never from here.
export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "New order (offline)",
  robots: { index: false, follow: false }
};

export default function OfflinePosPage() {
  return (
    <main className="min-h-dvh bg-stone-100 p-3" data-offline-pos="">
      <OfflinePos />
    </main>
  );
}

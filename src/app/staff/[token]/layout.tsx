import type { Metadata } from "next";
import { STAFF_TOKEN_PATTERN } from "@/lib/staff-portal-data";

// Points "Add to Home Screen" at this person's own staff page (see the
// manifest route), so shift alerts work from the installed app on iPhone.
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  if (!STAFF_TOKEN_PATTERN.test(token)) return {};
  return {
    manifest: `/staff/${token}/manifest.webmanifest`,
    // iPhone uses the touch icon, not the manifest, for the home-screen icon.
    icons: {
      icon: [{ url: "/icons/staff-icon-192.png", sizes: "192x192", type: "image/png" }],
      apple: [{ url: "/icons/staff-icon-192.png", sizes: "192x192", type: "image/png" }]
    },
    appleWebApp: { capable: true, title: "Staff", statusBarStyle: "default" }
  };
}

export default function StaffPageLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}

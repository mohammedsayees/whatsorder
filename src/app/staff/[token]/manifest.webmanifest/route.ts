import { NextResponse } from "next/server";
import { STAFF_TOKEN_PATTERN } from "@/lib/staff-portal-data";

// Per-staff PWA manifest. The global /manifest.json starts at /login, so
// "Add to Home Screen" from a staff page would open the dashboard login.
// iPhones only deliver Web Push to home-screen apps, so the installed app
// must open this person's own staff page. No lookup: the page itself still
// checks the link and the phone it is locked to.
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!STAFF_TOKEN_PATTERN.test(token)) return new NextResponse("Not found", { status: 404 });
  const base = `/staff/${token}`;
  return NextResponse.json(
    {
      id: base,
      name: "My staff page",
      short_name: "Staff",
      description: "Your shifts, clock in and out, and shift alerts.",
      start_url: base,
      scope: base,
      display: "standalone",
      background_color: "#fbfaf7",
      theme_color: "#1f8a5b",
      icons: [
        // Its own icon, so staff can tell it apart from the café's customer app.
        // Full-bleed with the artwork inside the safe zone, so it also works masked.
        { src: "/icons/staff-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/icons/staff-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/icons/staff-icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
      ],
      // Lets the install card see that this person's app is already installed.
      related_applications: [{ platform: "webapp", url: `${base}/manifest.webmanifest` }]
    },
    {
      headers: {
        "Content-Type": "application/manifest+json",
        "Cache-Control": "private, max-age=300",
        "X-Robots-Tag": "noindex"
      }
    }
  );
}

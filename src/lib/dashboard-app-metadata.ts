import type { Metadata } from "next";

// The dashboard as an installed app (app/manifest.ts opens /admin). The
// manifest icon covers Android and desktop; iPhone uses the touch icon, so the
// dashboard pages and the login page set it to the dashboard icon too, so the
// home-screen icon can't be mistaken for a café's customer app or the staff app.
export const dashboardAppMetadata: Metadata = {
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/dashboard-icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/dashboard-icon-512.png", sizes: "512x512", type: "image/png" }
    ],
    apple: [{ url: "/icons/dashboard-icon-192.png", sizes: "192x192", type: "image/png" }]
  },
  appleWebApp: { capable: true, title: "WhatsOrder", statusBarStyle: "default" }
};

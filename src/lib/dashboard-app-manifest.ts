import type { MetadataRoute } from "next";

// The one "WhatsOrder" app: the restaurant dashboard. Served at both
// /manifest.webmanifest (app/manifest.ts, linked by every page that doesn't
// set its own) and /manifest.json (public/, kept identical by a test). Café
// apps (/r/<slug>) and the staff app (/staff/<token>) have their own.
//
// id stays "/": apps installed before this change (start_url "/", no id) have
// that identity, so Chrome updates them to open the dashboard with the new
// icon instead of leaving a second app that opens the website.
export const dashboardAppManifest = {
  id: "/",
  name: "WhatsOrder Dashboard",
  short_name: "WhatsOrder",
  description: "Restaurant dashboard for managing WhatsOrder orders, menus and customers.",
  start_url: "/admin",
  scope: "/",
  display: "standalone",
  background_color: "#ffffff",
  theme_color: "#1f8a5b",
  icons: [
    { src: "/icons/dashboard-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icons/dashboard-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/icons/dashboard-icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
  ],
  // Lets the install card ask Chrome whether this app is already installed
  // (navigator.getInstalledRelatedApps). Both URLs serve this manifest.
  related_applications: [
    { platform: "webapp", url: "/manifest.webmanifest" },
    { platform: "webapp", url: "/manifest.json" }
  ]
} satisfies MetadataRoute.Manifest;

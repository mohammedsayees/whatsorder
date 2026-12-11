import type { Metadata, Viewport } from "next";
import { CLIENT_ERROR_SCRIPT } from "@/lib/client-error-script";
import { publicAppUrl } from "@/lib/public-app-url";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(publicAppUrl()),
  title: "WhatsOrder",
  description: "Structured WhatsApp ordering for small UAE restaurants.",
  applicationName: "WhatsOrder",
  // The dashboard app (app/manifest.ts); café and staff pages set their own.
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "WhatsOrder",
    statusBarStyle: "default"
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" }
    ],
    // iPhone's home-screen icon: the dashboard app's (see app/manifest.ts).
    apple: [{ url: "/icons/dashboard-icon-192.png", sizes: "192x192", type: "image/png" }]
  }
};

export const viewport: Viewport = {
  themeColor: "#1f8a5b",
  width: "device-width",
  initialScale: 1
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html data-scroll-behavior="smooth" lang="en">
      <body className="min-h-screen antialiased">
        {/* Error reporting (see lib/client-error-script.ts); first, so it sees early errors. */}
        <script dangerouslySetInnerHTML={{ __html: CLIENT_ERROR_SCRIPT }} />
        {children}
      </body>
    </html>
  );
}

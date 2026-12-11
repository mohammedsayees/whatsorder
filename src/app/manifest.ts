import type { MetadataRoute } from "next";
import { dashboardAppManifest } from "@/lib/dashboard-app-manifest";

// Installing WhatsOrder from any page (landing, login, dashboard) gives the
// dashboard app. See lib/dashboard-app-manifest.ts.
export default function manifest(): MetadataRoute.Manifest {
  return dashboardAppManifest;
}

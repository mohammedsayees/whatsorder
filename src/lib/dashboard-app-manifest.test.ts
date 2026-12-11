import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import siteManifest from "@/app/manifest";
import { dashboardAppManifest } from "./dashboard-app-manifest";

const publicDir = new URL("../../public/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", publicDir), "utf8")) as {
  id: string;
  start_url: string;
  scope: string;
  orientation?: string;
  icons: Array<{ src: string; purpose: string; sizes: string }>;
};
const migration = readFileSync(
  new URL("../../supabase/migrations/20270110090000_dashboard_push_subscriptions.sql", import.meta.url),
  "utf8"
).toLowerCase();

describe("dashboard app manifest", () => {
  it("opens the dashboard (there is no /login page)", () => {
    expect(manifest.start_url).toBe("/admin");
    expect(manifest.scope).toBe("/");
  });

  it("keeps the old app's identity, so installed WhatsOrder icons update instead of duplicating", () => {
    expect(manifest.id).toBe("/");
  });

  it("lists both of its URLs so the install card can tell it is already installed", () => {
    expect(dashboardAppManifest.related_applications).toEqual([
      { platform: "webapp", url: "/manifest.webmanifest" },
      { platform: "webapp", url: "/manifest.json" }
    ]);
  });

  it("is the same app at /manifest.json and /manifest.webmanifest", () => {
    expect(siteManifest()).toEqual(dashboardAppManifest);
    expect(manifest).toEqual(dashboardAppManifest);
  });

  it("works on tablets and computers in any orientation", () => {
    expect(manifest.orientation).toBeUndefined();
  });

  it("uses the dashboard icon, including a maskable one, and every icon exists", () => {
    expect(manifest.icons.every((icon) => icon.src.startsWith("/icons/dashboard-icon-"))).toBe(true);
    expect(manifest.icons.some((icon) => icon.purpose === "maskable")).toBe(true);
    for (const icon of manifest.icons) {
      expect(existsSync(new URL(icon.src.slice(1), publicDir))).toBe(true);
    }
  });

  it("ships the dashboard service worker", () => {
    expect(existsSync(new URL("dashboard-sw.js", publicDir))).toBe(true);
  });
});

describe("dashboard push migration", () => {
  it("keeps subscriptions service-role only", () => {
    expect(migration).toContain("alter table public.dashboard_push_subscriptions enable row level security");
    expect(migration).toContain("revoke all on table public.dashboard_push_subscriptions from public, anon, authenticated");
    expect(migration).toContain("dashboard_push_subscriptions must have no policies");
    expect(migration).not.toContain("create policy");
  });

  it("binds every subscription to a restaurant and a user", () => {
    expect(migration).toContain("restaurant_id uuid not null references public.restaurants(id) on delete cascade");
    expect(migration).toContain("user_id uuid not null references auth.users(id) on delete cascade");
    expect(migration).toContain("unique (restaurant_id, user_id, endpoint)");
  });
});

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/staff-portal-data", () => ({ STAFF_TOKEN_PATTERN: /^[A-Za-z0-9_-]{30,64}$/ }));

import { GET } from "./route";

const token = "A".repeat(32);

describe("staff page manifest", () => {
  it("installs the person's own staff page, not the dashboard login", async () => {
    const response = await GET(new Request("https://app.test"), { params: Promise.resolve({ token }) });
    expect(response.headers.get("content-type")).toContain("application/manifest+json");
    expect(response.headers.get("cache-control")).toContain("private");
    const body = await response.json();
    expect(body.start_url).toBe(`/staff/${token}`);
    expect(body.scope).toBe(`/staff/${token}`);
  });

  it("uses the staff icon, not the customer app icon, including a maskable one", async () => {
    const response = await GET(new Request("https://app.test"), { params: Promise.resolve({ token }) });
    const icons = (await response.json()).icons as Array<{ src: string; purpose: string }>;
    expect(icons.every((icon) => icon.src.startsWith("/icons/staff-icon-"))).toBe(true);
    expect(icons.some((icon) => icon.purpose === "maskable")).toBe(true);
  });

  it("lists itself so the install card can tell it is already installed", async () => {
    const response = await GET(new Request("https://app.test"), { params: Promise.resolve({ token }) });
    expect((await response.json()).related_applications).toEqual([
      { platform: "webapp", url: `/staff/${token}/manifest.webmanifest` }
    ]);
  });

  it("404s for anything that isn't a staff link", async () => {
    const response = await GET(new Request("https://app.test"), { params: Promise.resolve({ token: "../admin" }) });
    expect(response.status).toBe(404);
  });
});

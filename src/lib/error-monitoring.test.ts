import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { parseClientErrorReport } from "@/lib/client-error-report-parse";
import {
  alertText,
  fingerprintFor,
  normalizeMessage,
  sanitizePath,
  scrubAppError,
  scrubText,
  topFrame
} from "@/lib/error-monitoring-core";

describe("scrubText", () => {
  it("removes phone numbers in UAE and international formats", () => {
    expect(scrubText("No customer for +971 50 123 4567")).toBe("No customer for [phone]");
    expect(scrubText("lookup 0501234567 failed")).toBe("lookup [phone] failed");
    expect(scrubText("phone (050) 123-4567")).toBe("phone [phone]");
  });

  it("keeps short numbers such as amounts, counts and dates", () => {
    expect(scrubText("Expected 3 items, got 12 at 2026-12-08")).toBe("Expected 3 items, got 12 at 2026-12-08");
  });

  it("removes emails, JWTs, key=value secrets and long tokens", () => {
    expect(scrubText("user owner@cafe.ae not found")).toBe("user [email] not found");
    expect(scrubText("bad eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.abcdefghijk")).toBe("bad [jwt]");
    expect(scrubText("Authorization: Bearer sk_live_abcdef123456")).toContain("[redacted]");
    expect(scrubText("token=abcdefgh1234")).toBe("token=[redacted]");
    expect(scrubText("link Xk3j9QpLm2Vb8Nc4Rt7Ws1Yz6 expired")).toBe("link [token] expired");
  });

  it("keeps UUIDs, which identify rows rather than people", () => {
    const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
    expect(scrubText(`order ${id} missing`)).toBe(`order ${id} missing`);
  });
});

describe("sanitizePath", () => {
  it("drops query strings and hashes", () => {
    expect(sanitizePath("/r/chaixpress/checkout?phone=0501234567#x")).toBe("/r/chaixpress/checkout");
    expect(sanitizePath("https://example.com/r/chaixpress?token=abc")).toBe("/r/chaixpress");
  });

  it("replaces private-link tokens", () => {
    expect(sanitizePath("/rider/abc123")).toBe("/rider/[token]");
    expect(sanitizePath("/staff/abc/payslips/0f8fad5b-d9cb-469f-a165-70867728950e")).toBe(
      "/staff/[token]/payslips/0f8fad5b-d9cb-469f-a165-70867728950e"
    );
    expect(sanitizePath("/auth/wa/abc")).toBe("/auth/wa/[token]");
    expect(sanitizePath("/api/group-orders/abc/join")).toBe("/api/group-orders/[token]/join");
    expect(sanitizePath("/feedback/abc")).toBe("/feedback/[token]");
  });

  it("does not treat admin staff pages as private links", () => {
    expect(sanitizePath("/admin/staff/payroll")).toBe("/admin/staff/payroll");
  });

  it("replaces opaque, phone-like and email segments but keeps slugs", () => {
    expect(sanitizePath("/r/chaixpress/x/aVeryLongOpaqueSegment1234")).toBe("/r/chaixpress/x/[token]");
    expect(sanitizePath("/c/971501234567")).toBe("/c/[token]");
    expect(sanitizePath("/c/a%40b.com")).toBe("/c/[token]");
  });

  it("handles empty input", () => {
    expect(sanitizePath(null)).toBeNull();
    expect(sanitizePath("")).toBeNull();
  });
});

describe("scrubAppError", () => {
  it("bounds every field and cleans kind and route", () => {
    const scrubbed = scrubAppError({
      source: "server",
      kind: "render<script>",
      message: "x ".repeat(1000),
      stack: "y ".repeat(5000),
      path: "/r/chaixpress",
      route: "/r/[restaurantSlug]<b>",
      digest: "123 abc"
    });
    expect(scrubbed.kind).toBe("renderscript");
    expect(scrubbed.message.length).toBe(500);
    expect(scrubbed.stack?.length).toBe(4000);
    expect(scrubbed.route).toBe("/r/[restaurantSlug]b");
    expect(scrubbed.digest).toBe("123abc");
  });

  it("uses a placeholder for empty messages", () => {
    expect(scrubAppError({ source: "client", kind: "window", message: "  " }).message).toBe("Unknown error");
  });
});

describe("fingerprintFor", () => {
  const stackA = "Error: boom\n    at loadMenu (webpack-internal:///./src/lib/data.ts:10:5)\n    at x (node_modules/y.js:1:1)";
  const stackB = "Error: boom\n    at loadMenu (webpack-internal:///./src/lib/data.ts:99:12)\n    at x (node_modules/y.js:1:1)";

  it("groups the same error across ids, numbers and line numbers", async () => {
    const a = scrubAppError({
      source: "server",
      kind: "render",
      message: "Order 0f8fad5b-d9cb-469f-a165-70867728950e has 3 items",
      stack: stackA
    });
    const b = scrubAppError({
      source: "server",
      kind: "render",
      message: "Order 1f8fad5b-d9cb-469f-a165-70867728950f has 7 items",
      stack: stackB
    });
    expect(await fingerprintFor(a)).toBe(await fingerprintFor(b));
    expect(await fingerprintFor(a)).toMatch(/^[0-9a-f]{32}$/);
  });

  it("separates different errors", async () => {
    const a = scrubAppError({ source: "server", kind: "render", message: "boom", stack: stackA });
    const b = scrubAppError({ source: "server", kind: "action", message: "boom", stack: stackA });
    const c = scrubAppError({ source: "client", kind: "render", message: "boom", stack: stackA });
    const d = scrubAppError({ source: "server", kind: "render", message: "bang", stack: stackA });
    const prints = await Promise.all([a, b, c, d].map(fingerprintFor));
    expect(new Set(prints).size).toBe(4);
  });

  it("normalises messages and stack frames", () => {
    expect(normalizeMessage('Item "Karak" price 12 invalid')).toBe("Item <str> price <n> invalid");
    expect(topFrame(stackA)).toBe(topFrame(stackB));
    expect(topFrame(null)).toBe("");
  });
});

describe("alertText", () => {
  it("includes what, where and a link, with no query string", () => {
    const text = alertText(
      scrubAppError({ source: "server", kind: "action", message: "boom", path: "/r/chaixpress/checkout?x=1" }),
      { isNew: true, environment: "production", appUrl: "https://app.example/" }
    );
    expect(text).toContain("New error [production]");
    expect(text).toContain("server · action · /r/chaixpress/checkout");
    expect(text).toContain("https://app.example/super-admin/errors");
    expect(text).not.toContain("x=1");
  });
});

describe("parseClientErrorReport", () => {
  it("accepts a valid report", () => {
    expect(
      parseClientErrorReport(JSON.stringify({ kind: "window", message: "TypeError: x", path: "/r/a", stack: "s" }))
    ).toEqual({ kind: "window", message: "TypeError: x", path: "/r/a", stack: "s", digest: null });
  });

  it("rejects bad JSON, unknown kinds and missing messages", () => {
    expect(parseClientErrorReport("not json")).toBeNull();
    expect(parseClientErrorReport("[]")).toBeNull();
    expect(parseClientErrorReport(JSON.stringify({ kind: "server", message: "x" }))).toBeNull();
    expect(parseClientErrorReport(JSON.stringify({ kind: "window", message: "" }))).toBeNull();
  });

  it("bounds field lengths", () => {
    const report = parseClientErrorReport(
      JSON.stringify({ kind: "boundary", message: "m".repeat(5000), stack: "s".repeat(9000), digest: "d".repeat(200) })
    );
    expect(report?.message.length).toBe(1000);
    expect(report?.stack?.length).toBe(4000);
    expect(report?.digest?.length).toBe(80);
  });
});

describe("error monitoring migration", () => {
  const migration = readFileSync(
    resolve(process.cwd(), "supabase/migrations/20270104090000_error_monitoring.sql"),
    "utf8"
  );

  it("keeps the table super-admin read, service-role write", () => {
    expect(migration).toContain("enable row level security");
    expect(migration).toContain("using (public.is_super_admin())");
    expect(migration).toContain("revoke all on table public.app_error_groups from public, anon, authenticated;");
    expect(migration).not.toMatch(/for (insert|update|delete|all) to (anon|authenticated)/i);
  });

  it("locks record_app_error to the service role and self-verifies", () => {
    expect(migration).toMatch(/revoke all on function public\.record_app_error\([^)]*\)\s+from public, anon, authenticated;/);
    expect(migration).toMatch(/grant execute on function public\.record_app_error\([^)]*\)\s+to service_role;/);
    expect(migration).toContain("record_app_error must be service-role only");
  });

  it("caps new groups per hour and purges old ones", () => {
    expect(migration).toContain("recent_new >= 300");
    expect(migration).toContain("interval '90 days'");
  });
});

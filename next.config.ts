import type { NextConfig } from "next";
import { maintenanceRewrites } from "./src/lib/maintenance-config";

function configuredSupabaseHost() {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    return url.protocol === "https:" ? url.hostname : null;
  } catch {
    return null;
  }
}

const supabaseHost = configuredSupabaseHost();
const supabaseHttpsOrigin = supabaseHost ? `https://${supabaseHost}` : "";
const supabaseWssOrigin = supabaseHost ? `wss://${supabaseHost}` : "";
const scriptPolicy =
  process.env.NODE_ENV === "development"
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
    : "script-src 'self' 'unsafe-inline'";
const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  `frame-src 'self' ${supabaseHttpsOrigin}`.trim(),
  scriptPolicy,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  `connect-src 'self' ${supabaseHttpsOrigin} ${supabaseWssOrigin}`.trim(),
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  ...(process.env.NODE_ENV === "production" ? ["upgrade-insecure-requests"] : [])
].join("; ");

const nextConfig: NextConfig = {
  // A separate lockfile exists above this repository on local machines. Keep
  // server output tracing scoped to WhatsOrder so deploy artifacts do not scan
  // or include unrelated files from the parent directory.
  outputFileTracingRoot: process.cwd(),
  // Native Rust addon — must load via require at runtime, not be bundled.
  // satori (>=0.33.5) shapes text with harfbuzzjs, which reads hb.wasm from
  // its own package folder at runtime; bundling it breaks that path.
  serverExternalPackages: ["@resvg/resvg-js", "satori", "harfbuzzjs"],
  experimental: {
    // Finance scanner accepts a validated 10 MB file plus multipart overhead.
    // Every receiving action still enforces magic bytes, type, pages and size.
    serverActions: { bodySizeLimit: "11mb" }
  },
  // Poster Studio reads its font files (assets/fonts/*.woff) at runtime; the
  // tracer can't see fs reads, so include them for the render route.
  outputFileTracingIncludes: {
    "/api/poster/generate": ["./assets/fonts/*.woff", "./node_modules/harfbuzzjs/hb.wasm"],
    "/api/menu/print-pdf": [
      "./assets/fonts/*.woff",
      "./node_modules/harfbuzzjs/hb.wasm",
      "./node_modules/@fontsource/cairo/files/*.woff"
    ]
  },
  images: {
    // Keep each optimized variant for 31 days instead of re-fetching and
    // re-transforming it every hour (stored objects say max-age=3600, and
    // Vercel otherwise honours that — 342 origin fetches/day at ~850 KB in
    // Nov 2026). Safe because every optimized source has a unique,
    // never-overwritten path (menu item photos, restaurant logo/cover:
    // `<name>-<Date.now()>.webp`, upsert: false); replacing an image changes
    // its URL. Do not route overwrite-in-place paths (poster art, chat media)
    // through next/image.
    minimumCacheTTL: 2_678_400,
    // Only the configured Supabase project can use the image optimizer.
    // Admin-entered external image URLs remain supported as unoptimized images.
    remotePatterns: supabaseHost
      ? [{ protocol: "https", hostname: supabaseHost }]
      : []
  },
  async rewrites() {
    // Empty unless MAINTENANCE_MODE=true at build time (src/lib/maintenance-config.ts).
    return { beforeFiles: maintenanceRewrites(), afterFiles: [], fallback: [] };
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(self)"
          }
        ]
      }
    ];
  }
};

export default nextConfig;

import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
const path = (value: string) => fileURLToPath(new URL(value, import.meta.url));
export default defineConfig({
 define: { "process.env.NEXT_PUBLIC_DEMO_WHATSAPP_NUMBER": JSON.stringify("971500000000") },
 root: path("./fixture"), server: { host: "127.0.0.1", port: 4173, strictPort: true, fs: { allow: [path("../..")] } },
 oxc: { jsx: { runtime: "automatic" } },
 resolve: { alias: [
  { find: "@/app/admin/orders/quick-product-actions", replacement: path("./fixture/actions.ts") },
  { find: "@/app/admin/orders/actions", replacement: path("./fixture/actions.ts") },
  { find: "@/app/admin/orders/tax-actions", replacement: path("./fixture/actions.ts") },
  { find: "@/app/actions", replacement: path("./fixture/actions.ts") },
  { find: "@/app/staff/[token]/feedback-actions", replacement: path("./fixture/actions.ts") },
  { find: "@/app/admin/push-actions", replacement: path("./fixture/actions.ts") },
  { find: "@/app/r/[restaurantSlug]/checkout/actions", replacement: path("./fixture/actions.ts") },
  { find: /^@\/app\/admin\/finance\/(bills\/|documents\/|paid-outs\/)?actions$/, replacement: path("./fixture/vendor-actions.ts") },
  { find: "@/app/admin/shifts/vendors/actions", replacement: path("./fixture/vendor-actions.ts") },
  { find: "@/app/admin/shifts/actions", replacement: path("./fixture/vendor-actions.ts") },
  { find: "next/link", replacement: path("./fixture/link.tsx") },
  { find: "next/image", replacement: path("./fixture/image.tsx") },
  { find: "next/navigation", replacement: path("./fixture/navigation.ts") },
  { find: "@", replacement: path("../../src") }
 ] }
});

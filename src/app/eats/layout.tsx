import type { Metadata } from "next";

// WhatsOrder Eats: public area directory. Own layout so nothing from the
// admin or storefront shells is loaded here (see scripts/bundle-budget.mjs).
export const metadata: Metadata = {
  title: { default: "WhatsOrder Eats", template: "%s · WhatsOrder Eats" },
  description:
    "Order from local restaurants at in-store prices. No service fee; the restaurant delivers. | اطلب من مطاعم منطقتك بنفس أسعار المطعم.",
  openGraph: { type: "website", siteName: "WhatsOrder Eats" }
};

export default function EatsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className="min-h-screen bg-linen">{children}</div>;
}

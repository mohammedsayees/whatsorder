import { requirePosSection } from "@/lib/plan-gates";

// Part of the in-store POS: not included in the Eats Listing plan.
export default async function PosSectionLayout({ children }: { children: React.ReactNode }) {
  await requirePosSection();
  return children;
}

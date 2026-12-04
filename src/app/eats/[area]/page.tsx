import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EatsAreaListings } from "@/components/eats/EatsAreaListings";
import { getEatsArea, getEatsAreaListings, getEatsAreas } from "@/lib/eats-data";

// Edge-cached HTML, rebuilt at most once a minute per area: the database sees
// one listings call per area per minute however many people browse.
export const revalidate = 60;
export const dynamicParams = true;

export async function generateStaticParams() {
  const areas = await getEatsAreas();
  return areas.map((area) => ({ area: area.slug }));
}

export async function generateMetadata({
  params
}: {
  params: Promise<{ area: string }>;
}): Promise<Metadata> {
  const { area: areaSlug } = await params;
  const area = await getEatsArea(areaSlug);
  if (!area) {
    return { title: "Area not found" };
  }
  const place = `${area.name}, ${area.city}`;
  return {
    title: `Food delivery in ${place}`,
    description: `Order from restaurants delivering to ${place} at in-store prices. No service fee. | اطلب من مطاعم ${area.name_ar ?? area.name}`,
    alternates: { canonical: `/eats/${area.slug}` }
  };
}

export default async function EatsAreaPage({ params }: { params: Promise<{ area: string }> }) {
  const { area: areaSlug } = await params;
  const area = await getEatsArea(areaSlug);
  if (!area) {
    notFound();
  }
  const listings = await getEatsAreaListings(area.slug);

  return (
    <EatsAreaListings area={area} listings={listings} renderedAt={new Date().toISOString()} />
  );
}

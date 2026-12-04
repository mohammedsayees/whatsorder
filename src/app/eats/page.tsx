import { EatsAreaPicker } from "@/components/eats/EatsAreaPicker";
import { getEatsAreaListings, getEatsAreas } from "@/lib/eats-data";

// Areas change rarely (added by migration); the picker is static for an hour.
// Listing changes revalidate the shared Eats cache tag, which refreshes it sooner.
export const revalidate = 3600;

export default async function EatsPage() {
  const areas = await getEatsAreas();
  // Cuisines each area actually serves, so "What are you craving?" only offers
  // what someone can order. Reuses the per-area listings cache.
  const cuisinesByArea = Object.fromEntries(
    await Promise.all(
      areas.map(async (area) => {
        const listings = await getEatsAreaListings(area.slug);
        const tags: string[] = [...new Set(listings.flatMap((listing) => listing.cuisine_tags))];
        return [area.slug, tags] as const;
      })
    )
  );
  return <EatsAreaPicker areas={areas} cuisinesByArea={cuisinesByArea} />;
}

import { EatsAreaPicker } from "@/components/eats/EatsAreaPicker";
import { getEatsAreas } from "@/lib/eats-data";

// Areas change rarely (added by migration); the picker is static for an hour.
export const revalidate = 3600;

export default async function EatsPage() {
  const areas = await getEatsAreas();
  return <EatsAreaPicker areas={areas} />;
}

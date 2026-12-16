import { requireRestaurantAdmin } from "@/lib/super-admin-auth";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  await requireRestaurantAdmin({ area: "staff" });
  return children;
}

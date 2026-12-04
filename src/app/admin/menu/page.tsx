import Link from "next/link";
import { FileDown, Share2, Sparkles } from "lucide-react";
import { MenuManager } from "@/components/admin/MenuManager";
import { OffersManager } from "@/components/admin/OffersManager";
import { OptionGroupsManager } from "@/components/admin/OptionGroupsManager";
import { BillingSoftBlock } from "@/components/admin/BillingSoftBlock";
import { BulkAiPhotos } from "@/components/admin/BulkAiPhotos";
import { isManagementBlocked } from "@/lib/billing";
import { getTenantAccess } from "@/lib/billing-data";
import { getHiddenMenuCategories, getMenu, getMenuOffers, getMenuOptionCatalog } from "@/lib/data";
import { getSupabaseAdmin } from "@/lib/supabase";
import { requireRestaurantAdmin } from "@/lib/super-admin-auth";

type MenuTab = "items" | "options" | "offers" | "photos";

export default async function AdminMenuPage({
  searchParams
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ restaurant, role }, query] = await Promise.all([
    requireRestaurantAdmin(),
    searchParams
  ]);

  const access = await getTenantAccess(restaurant.id);
  if (isManagementBlocked(access.access)) {
    return <BillingSoftBlock surface="Menu management" />;
  }

  const [menu, offers, optionCatalog, hiddenCategories] = await Promise.all([
    getMenu(restaurant.id, { admin: true }),
    getMenuOffers(restaurant.id, { admin: true }),
    getMenuOptionCatalog(restaurant.id, { admin: true }),
    getHiddenMenuCategories(restaurant.id)
  ]);
  const hasDatabaseAccess = Boolean(getSupabaseAdmin());
  const canWrite =
    hasDatabaseAccess && ["restaurant_admin", "owner", "manager"].includes(role);
  const canManageOffers =
    canWrite;
  const itemsWithoutPhotos = menu.items
    .filter((item) => !item.image_url)
    .map((item) => ({ id: item.id, name: item.name }));
  // One job per tab instead of four managers stacked on one long page.
  const tabs: { value: MenuTab; label: string; count: number }[] = [
    { value: "items", label: "Items", count: menu.items.length },
    { value: "options", label: "Options", count: optionCatalog.groups.length },
    { value: "offers", label: "Offers", count: offers.length },
    ...(canWrite
      ? [{ value: "photos" as const, label: "AI photos", count: itemsWithoutPhotos.length }]
      : [])
  ];
  const tab = tabs.find((entry) => entry.value === query.tab)?.value ?? "items";

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-black">Menu management</h1>
          <p className="mt-2 text-stone-600">
            Add items, edit prices, tag Best Sellers, and mark items unavailable when the kitchen runs out.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canWrite ? (
            <Link
              className="focus-ring inline-flex items-center gap-2 rounded-lg bg-leaf px-4 py-3 font-black text-white hover:bg-leaf/90"
              href="/admin/share"
            >
              <Share2 size={18} />
              Share QR & link
            </Link>
          ) : null}
          <Link
            className="focus-ring inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-4 py-3 font-black text-ink hover:bg-stone-50"
            href="/admin/menu/print"
          >
            <FileDown size={18} />
            Print menu
          </Link>
          {canWrite ? (
            <Link
              className="focus-ring inline-flex items-center gap-2 rounded-lg border border-leaf px-4 py-3 font-black text-leaf hover:bg-mint"
              href="/admin/menu/import"
            >
              <Sparkles size={18} />
              AI Menu Builder
            </Link>
          ) : null}
        </div>
      </div>
      {!hasDatabaseAccess ? (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">
          Demo mode is read-only. Connect Supabase in .env.local to enable menu writes.
        </p>
      ) : role === "staff" ? (
        <p className="mt-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-800">
          Staff accounts can view the menu but only managers and owners can change menu content.
        </p>
      ) : null}
      <nav aria-label="Menu sections" className="mt-6 flex gap-2 overflow-x-auto border-b border-stone-200 pb-3">
        {tabs.map((entry) => (
          <Link
            aria-current={tab === entry.value ? "page" : undefined}
            className={`focus-ring shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-sm font-black ${
              tab === entry.value
                ? "bg-ink text-white shadow-sm"
                : "bg-stone-100 text-stone-600 hover:bg-stone-200"
            }`}
            href={entry.value === "items" ? "/admin/menu" : `/admin/menu?tab=${entry.value}`}
            key={entry.value}
          >
            {entry.label}
            <span
              className={`ml-2 rounded-full px-2 py-0.5 text-xs ${
                tab === entry.value ? "bg-white/20" : "bg-white"
              }`}
            >
              {entry.count}
            </span>
          </Link>
        ))}
      </nav>

      <div className="mt-6">
        {tab === "items" ? (
          <MenuManager categories={[...menu.categories, ...hiddenCategories]} items={menu.items} canWrite={canWrite} optionCatalog={optionCatalog} restaurant={restaurant} restaurantSlug={restaurant.slug} />
        ) : null}
        {tab === "options" ? (
          <OptionGroupsManager canWrite={canWrite} catalog={optionCatalog} restaurant={restaurant} />
        ) : null}
        {tab === "offers" ? (
          <OffersManager
            canWrite={canManageOffers}
            items={menu.items}
            offers={offers}
            restaurant={restaurant}
          />
        ) : null}
        {tab === "photos" ? (
          itemsWithoutPhotos.length > 0 ? (
            <BulkAiPhotos items={itemsWithoutPhotos} />
          ) : (
            <div className="rounded-lg border border-dashed border-stone-300 bg-white px-5 py-14 text-center">
              <p className="font-black">Every item has a photo</p>
              <p className="mt-1 text-sm text-stone-500">
                Items added without a photo will show up here for AI photo generation.
              </p>
            </div>
          )
        ) : null}
      </div>
    </main>
  );
}

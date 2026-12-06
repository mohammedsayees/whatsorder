"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3,
  Bike,
  BriefcaseBusiness,
  ClipboardList,
  CreditCard,
  IdCard,
  Landmark,
  Lock,
  Megaphone,
  MenuSquare,
  MessagesSquare,
  MessageSquareText,
  MoreHorizontal,
  PieChart,
  Settings,
  Users,
  WalletCards,
  X,
  type LucideIcon
} from "lucide-react";
import { activeAdminNavHref, splitMobileNav } from "@/lib/admin-nav";

const icons = {
  dashboard: BarChart3,
  orders: ClipboardList,
  shifts: WalletCards,
  riders: Bike,
  menu: MenuSquare,
  customers: Users,
  chats: MessagesSquare,
  staff: IdCard,
  jobs: BriefcaseBusiness,
  marketing: Megaphone,
  reports: PieChart,
  finance: Landmark,
  feedback: MessageSquareText,
  settings: Settings,
  billing: CreditCard
} satisfies Record<string, LucideIcon>;

export type AdminNavIcon = keyof typeof icons;
export type AdminNavItem = {
  href: string;
  label: string;
  icon: AdminNavIcon;
  /** Set when the section is outside the plan: the item opens this upgrade page. */
  lockedHref?: string;
};

const linkBase =
  "focus-ring relative flex min-w-0 flex-1 flex-col items-center gap-1 rounded-lg px-1 py-2 text-[11px] font-bold lg:w-full lg:flex-none lg:flex-row lg:px-3 lg:py-3 lg:text-sm";
const linkIdle = "text-stone-600 hover:bg-mint hover:text-leaf";
const linkActive = "bg-mint text-leaf lg:font-black";

export function AdminNav({
  chatBadge,
  items,
  moreFooter
}: {
  /** Rendered once, next to the WhatsApp item, wherever it sits. */
  chatBadge?: React.ReactNode;
  items: AdminNavItem[];
  /** Phones only: shown at the bottom of the More sheet (sign out). */
  moreFooter?: React.ReactNode;
}) {
  const pathname = usePathname() ?? "";
  const [moreOpen, setMoreOpen] = useState(false);
  const activeHref = activeAdminNavHref(
    pathname,
    items.filter((item) => !item.lockedHref).map((item) => item.href)
  );
  const { secondary } = splitMobileNav(items.map((item) => ({ ...item, locked: Boolean(item.lockedHref) })));
  const secondaryHrefs = new Set(secondary.map((item) => item.href));
  const moreActive = activeHref !== null && secondaryHrefs.has(activeHref);

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMoreOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  return (
    <>
      <nav
        aria-label="Admin navigation"
        className="flex gap-1 p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] lg:block lg:min-h-0 lg:flex-1 lg:space-y-1 lg:overflow-y-auto lg:overscroll-y-contain lg:px-3 lg:pb-4 lg:[scrollbar-gutter:stable]"
      >
        {items.map((item) => {
          const Icon = icons[item.icon];
          const active = item.href === activeHref;
          // Items behind "More" are hidden on phones only.
          const phoneHidden = secondaryHrefs.has(item.href) ? "hidden lg:flex" : "";

          return (
            <Link
              aria-current={active ? "page" : undefined}
              aria-label={item.lockedHref ? `${item.label} (upgrade to unlock)` : undefined}
              className={`${linkBase} ${
                item.lockedHref ? "text-stone-400 hover:bg-stone-100" : active ? linkActive : linkIdle
              } ${phoneHidden}`}
              href={item.lockedHref ?? item.href}
              key={item.href}
            >
              <Icon size={18} />
              <span className="max-w-full truncate">{item.label}</span>
              {item.lockedHref ? (
                <Lock aria-hidden="true" className="shrink-0 lg:ml-auto" size={14} />
              ) : item.icon === "chats" ? (
                chatBadge
              ) : null}
            </Link>
          );
        })}
        {secondary.length > 0 || moreFooter ? (
          <button
            aria-controls="admin-more-nav"
            aria-expanded={moreOpen}
            className={`${linkBase} ${moreActive || moreOpen ? linkActive : linkIdle} lg:hidden`}
            onClick={() => setMoreOpen((open) => !open)}
            type="button"
          >
            <MoreHorizontal size={18} />
            More
          </button>
        ) : null}
      </nav>

      {moreOpen ? (
        <div className="lg:hidden">
          <button
            aria-label="Close menu"
            className="fixed inset-0 z-30 bg-ink/30"
            onClick={() => setMoreOpen(false)}
            type="button"
          />
          <div
            className="fixed inset-x-0 bottom-0 z-40 rounded-t-2xl border-t border-stone-200 bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl"
            id="admin-more-nav"
            role="dialog"
            aria-label="More sections"
          >
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-black text-ink">More</p>
              <button
                aria-label="Close menu"
                className="focus-ring rounded-lg p-2 text-stone-600 hover:bg-stone-100"
                onClick={() => setMoreOpen(false)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {secondary.map((item) => {
                const Icon = icons[item.icon];
                const active = item.href === activeHref;
                return (
                  <Link
                    aria-current={active ? "page" : undefined}
                    className={`focus-ring flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-xs font-bold ${
                      active
                        ? "border-leaf bg-mint text-leaf"
                        : "border-stone-200 text-stone-700 hover:bg-stone-50"
                    }`}
                    aria-label={item.lockedHref ? `${item.label} (upgrade to unlock)` : undefined}
                    href={item.lockedHref ?? item.href}
                    key={item.href}
                  >
                    <Icon size={20} />
                    <span className="flex items-center gap-1 text-center">
                      {item.label}
                      {item.lockedHref ? <Lock aria-hidden="true" size={12} /> : null}
                    </span>
                  </Link>
                );
              })}
            </div>
            {moreFooter ? <div className="mt-4 border-t border-stone-100 pt-3">{moreFooter}</div> : null}
          </div>
        </div>
      ) : null}
    </>
  );
}

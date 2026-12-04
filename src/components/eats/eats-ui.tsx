// Small presentational pieces shared by the two /eats pages (area picker and
// area listings). Plain markup, inline SVG and emoji only: no images, fonts or
// libraries, so the /eats bundles stay inside scripts/bundle-budget.mjs.

import type { EatsLanguage } from "@/lib/eats";

export const CUISINE_EMOJI: Record<string, string> = {
  "karak-tea": "🫖",
  coffee: "☕",
  cafeteria: "🍽️",
  breakfast: "🍳",
  bakery: "🥐",
  sandwiches: "🥪",
  shawarma: "🌯",
  grills: "🍢",
  arabic: "🧆",
  indian: "🍛",
  pakistani: "🍲",
  filipino: "🍜",
  chinese: "🥡",
  burgers: "🍔",
  pizza: "🍕",
  seafood: "🦐",
  healthy: "🥗",
  juices: "🧃",
  desserts: "🍰"
};

const paths = {
  pin: "M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  search: "M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14Zm5-2 4 4",
  chevron: "m9 6 6 6-6 6",
  back: "m15 6-6 6 6 6",
  down: "m6 9 6 6 6-6",
  locate: "M12 19a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm0-4a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm0-13v3m0 14v3M2 12h3m14 0h3"
} as const;

export function Icon({ name, className = "h-5 w-5" }: { name: keyof typeof paths; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`${className} ${name === "chevron" || name === "back" ? "rtl:-scale-x-100" : ""}`}
    >
      <path d={paths[name]} />
    </svg>
  );
}

const banners = {
  en: [
    { big: "Same price", small: "as at the counter. No marked-up menus.", tone: "bg-leaf text-white" },
    { big: "AED 0", small: "service fee. You pay the restaurant only.", tone: "bg-saffron text-ink" },
    { big: "Their rider", small: "The restaurant delivers your order itself.", tone: "bg-ink text-white" }
  ],
  ar: [
    { big: "نفس السعر", small: "كما في المطعم. بدون زيادة على المنيو.", tone: "bg-leaf text-white" },
    { big: "0 د.إ", small: "رسوم خدمة. تدفع للمطعم فقط.", tone: "bg-saffron text-ink" },
    { big: "مندوب المطعم", small: "المطعم نفسه يوصّل طلبك.", tone: "bg-ink text-white" }
  ]
} as const;

/** Talabat/noon-style promo rail, carrying WhatsOrder Eats' real promises (no invented offers). */
export function ValueBanners({ language }: { language: EatsLanguage }) {
  return (
    <ul className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
      {banners[language].map((banner) => (
        <li
          key={banner.big}
          className={`flex w-40 shrink-0 snap-start flex-col justify-between rounded-3xl p-4 sm:w-48 ${banner.tone}`}
        >
          <span className="text-2xl font-extrabold leading-none tracking-tight">{banner.big}</span>
          <span className="mt-6 text-xs leading-snug opacity-90">{banner.small}</span>
        </li>
      ))}
    </ul>
  );
}

export function CuisineCircle({
  tag,
  label,
  active,
  onClick
}: {
  tag: string | null;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className="flex w-16 shrink-0 flex-col items-center gap-1.5 text-center"
    >
      <span
        className={`flex h-16 w-16 items-center justify-center rounded-full text-3xl transition ${
          active ? "bg-leaf ring-2 ring-leaf ring-offset-2 ring-offset-linen" : "bg-white shadow-soft"
        }`}
      >
        {tag ? CUISINE_EMOJI[tag] ?? "🍴" : "🍴"}
      </span>
      <span className={`w-full truncate text-xs ${active ? "font-semibold text-leaf" : "text-ink/80"}`}>
        {label}
      </span>
    </button>
  );
}

export function Chip({
  active,
  onClick,
  children
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex shrink-0 items-center gap-1 rounded-full border px-3.5 py-2 text-sm font-medium transition ${
        active ? "border-ink bg-ink text-white" : "border-ink/15 bg-white text-ink"
      }`}
    >
      {children}
    </button>
  );
}

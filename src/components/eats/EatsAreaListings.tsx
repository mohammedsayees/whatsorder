"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  EATS_LANGUAGE_STORAGE_KEY,
  areaName,
  cuisineLabel,
  eatsAttributionSource,
  isListingOpen,
  listingName,
  rankListings,
  type EatsArea,
  type EatsLanguage,
  type EatsListing
} from "@/lib/eats";
import { haversineKm } from "@/lib/geo";

const copy = {
  en: {
    title: (area: string) => `Order from restaurants delivering to ${area}`,
    lead: "Same prices as in the restaurant. No service fee. The restaurant's own rider delivers.",
    useLocation: "Use my location",
    locating: "Finding you…",
    locationFailed: "Couldn't get your location. Showing distance from the area centre.",
    freeDelivery: "Free delivery",
    all: "All",
    open: "Open",
    closed: "Closed",
    delivery: (fee: string) => `Delivery ${fee}`,
    minimum: (amount: string) => `Min ${amount}`,
    km: (km: string) => `${km} km`,
    empty: "No restaurants match yet. Check back soon.",
    noneYet: "Restaurants in this area are joining soon.",
    footer: "Orders, delivery and support are by each restaurant. Prices are set by the restaurant.",
    language: "عربي",
    otherAreas: "Other areas"
  },
  ar: {
    title: (area: string) => `اطلب من مطاعم توصّل إلى ${area}`,
    lead: "نفس أسعار المطعم. بدون رسوم خدمة. يوصّل مندوب المطعم نفسه.",
    useLocation: "استخدم موقعي",
    locating: "جارٍ تحديد موقعك…",
    locationFailed: "تعذّر تحديد موقعك. نعرض المسافة من وسط المنطقة.",
    freeDelivery: "توصيل مجاني",
    all: "الكل",
    open: "مفتوح",
    closed: "مغلق",
    delivery: (fee: string) => `التوصيل ${fee}`,
    minimum: (amount: string) => `الحد الأدنى ${amount}`,
    km: (km: string) => `${km} كم`,
    empty: "لا توجد مطاعم مطابقة حالياً.",
    noneYet: "المطاعم في هذه المنطقة تنضم قريباً.",
    footer: "الطلب والتوصيل والدعم من كل مطعم مباشرة. الأسعار يحددها المطعم.",
    language: "English",
    otherAreas: "مناطق أخرى"
  }
} as const;

function money(amount: number, language: EatsLanguage) {
  const value = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  return language === "ar" ? `${value} د.إ` : `AED ${value}`;
}

type Coordinates = { latitude: number; longitude: number };

export function EatsAreaListings({
  area,
  listings,
  renderedAt
}: {
  area: EatsArea;
  listings: EatsListing[];
  /** Server render time, so the first client render matches the HTML. */
  renderedAt: string;
}) {
  const [language, setLanguage] = useState<EatsLanguage>("en");
  const [now, setNow] = useState(() => new Date(renderedAt));
  const [cuisine, setCuisine] = useState<string | null>(null);
  const [freeOnly, setFreeOnly] = useState(false);
  const [customer, setCustomer] = useState<Coordinates | null>(null);
  const [locationState, setLocationState] = useState<"idle" | "locating" | "failed">("idle");

  useEffect(() => {
    try {
      if (window.localStorage.getItem(EATS_LANGUAGE_STORAGE_KEY) === "ar") {
        queueMicrotask(() => setLanguage("ar"));
      }
    } catch {
      // Storage blocked: stay in English.
    }
    queueMicrotask(() => setNow(new Date()));
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  function switchLanguage() {
    const next = language === "ar" ? "en" : "ar";
    setLanguage(next);
    try {
      window.localStorage.setItem(EATS_LANGUAGE_STORAGE_KEY, next);
    } catch {
      // Ignore: the choice just won't be remembered.
    }
  }

  function locate() {
    if (!("geolocation" in navigator)) {
      setLocationState("failed");
      return;
    }
    setLocationState("locating");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCustomer({ latitude: position.coords.latitude, longitude: position.coords.longitude });
        setLocationState("idle");
      },
      () => setLocationState("failed"),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 }
    );
  }

  const t = copy[language];
  const direction = language === "ar" ? "rtl" : "ltr";

  const distanceOf = useMemo(
    () =>
      customer
        ? (listing: EatsListing) =>
            haversineKm(customer.latitude, customer.longitude, listing.latitude, listing.longitude)
        : undefined,
    [customer]
  );

  const cuisines = useMemo(() => {
    const present = new Set(listings.flatMap((listing) => listing.cuisine_tags));
    return [...present].filter((tag) => cuisineLabel(tag, "en") !== null);
  }, [listings]);

  const visible = useMemo(() => {
    const filtered = listings.filter(
      (listing) =>
        (!cuisine || listing.cuisine_tags.includes(cuisine)) &&
        (!freeOnly || !listing.delivery_fee)
    );
    return rankListings(filtered, { now, distanceOf });
  }, [listings, cuisine, freeOnly, now, distanceOf]);

  const source = eatsAttributionSource(area.slug);

  return (
    <div dir={direction} lang={language} className="mx-auto w-full max-w-3xl px-4 pb-16">
      <header className="flex items-center justify-between gap-3 py-4">
        <Link href="/eats" className="text-sm font-semibold text-leaf">
          WhatsOrder Eats
        </Link>
        <button
          type="button"
          onClick={switchLanguage}
          className="rounded-full border border-ink/15 px-3 py-1 text-sm font-medium text-ink"
        >
          {t.language}
        </button>
      </header>

      <section className="py-2">
        <h1 className="text-2xl font-bold leading-tight text-ink">
          {t.title(areaName(area, language))}
        </h1>
        <p className="mt-2 text-sm text-ink/70">{t.lead}</p>
      </section>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={locate}
          disabled={locationState === "locating"}
          className="rounded-full bg-leaf px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
        >
          {locationState === "locating" ? t.locating : t.useLocation}
        </button>
        <button
          type="button"
          aria-pressed={freeOnly}
          onClick={() => setFreeOnly((value) => !value)}
          className={`rounded-full border px-3 py-2 text-sm ${
            freeOnly ? "border-leaf bg-mint text-leaf" : "border-ink/15 text-ink"
          }`}
        >
          {t.freeDelivery}
        </button>
      </div>
      {locationState === "failed" ? (
        <p className="mt-2 text-xs text-ink/60">{t.locationFailed}</p>
      ) : null}

      {cuisines.length > 1 ? (
        <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1">
          <button
            type="button"
            aria-pressed={cuisine === null}
            onClick={() => setCuisine(null)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${
              cuisine === null ? "border-ink bg-ink text-white" : "border-ink/15 text-ink"
            }`}
          >
            {t.all}
          </button>
          {cuisines.map((tag) => (
            <button
              key={tag}
              type="button"
              aria-pressed={cuisine === tag}
              onClick={() => setCuisine(cuisine === tag ? null : tag)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${
                cuisine === tag ? "border-ink bg-ink text-white" : "border-ink/15 text-ink"
              }`}
            >
              {cuisineLabel(tag, language)}
            </button>
          ))}
        </div>
      ) : null}

      <ul className="mt-4 grid grid-cols-1 gap-3">
        {visible.map((listing) => {
          const open = isListingOpen(listing, now);
          const km = distanceOf ? distanceOf(listing) : Number(listing.distance_km);
          const fee = listing.delivery_fee ?? 0;
          const tags = listing.cuisine_tags
            .map((tag) => cuisineLabel(tag, language))
            .filter(Boolean)
            .join(" · ");
          return (
            <li key={listing.id} className="min-w-0">
              <a
                href={`/r/${encodeURIComponent(listing.slug)}?src=${source}`}
                className={`flex gap-3 rounded-2xl border border-ink/10 bg-white p-3 shadow-soft ${
                  open ? "" : "opacity-60"
                }`}
              >
                {listing.logo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- stored URLs; no per-card image optimisation cost.
                  <img
                    src={listing.logo_url}
                    alt=""
                    width={64}
                    height={64}
                    loading="lazy"
                    decoding="async"
                    className="h-16 w-16 shrink-0 rounded-xl object-cover"
                  />
                ) : (
                  <div className="h-16 w-16 shrink-0 rounded-xl bg-mint" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <h2 dir="auto" className="min-w-0 truncate font-semibold text-ink">{listingName(listing, language)}</h2>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                        open ? "bg-mint text-leaf" : "bg-ink/5 text-ink/60"
                      }`}
                    >
                      {open ? t.open : t.closed}
                    </span>
                  </div>
                  {tags ? <p className="mt-0.5 truncate text-sm text-ink/70">{tags}</p> : null}
                  <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink/70">
                    <span className={fee === 0 ? "font-semibold text-leaf" : ""}>
                      {fee === 0 ? t.freeDelivery : t.delivery(money(fee, language))}
                    </span>
                    {listing.minimum_order_amount ? (
                      <span>{t.minimum(money(listing.minimum_order_amount, language))}</span>
                    ) : null}
                    <span>{t.km(km.toFixed(1))}</span>
                    {listing.average_rating !== null && listing.rating_count > 0 ? (
                      <span>
                        ★ {listing.average_rating.toFixed(1)} ({listing.rating_count})
                      </span>
                    ) : null}
                  </p>
                </div>
              </a>
            </li>
          );
        })}
      </ul>

      {visible.length === 0 ? (
        <p className="mt-8 text-center text-sm text-ink/60">
          {listings.length === 0 ? t.noneYet : t.empty}
        </p>
      ) : null}

      <footer className="mt-10 border-t border-ink/10 pt-4 text-xs text-ink/60">
        <p>{t.footer}</p>
        <Link href="/eats" className="mt-2 inline-block font-medium text-leaf">
          {t.otherAreas}
        </Link>
      </footer>
    </div>
  );
}

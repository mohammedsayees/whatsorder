"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  EATS_CUISINE_TAGS,
  EATS_LANGUAGE_STORAGE_KEY,
  areaName,
  cuisineLabel,
  eatsAttributionSource,
  isEatsCuisineTag,
  isListingOpen,
  listingName,
  rankListings,
  type EatsArea,
  type EatsLanguage,
  type EatsListing
} from "@/lib/eats";
import { haversineKm } from "@/lib/geo";
import { CUISINE_EMOJI, Chip, CuisineCircle, Icon, ValueBanners } from "@/components/eats/eats-ui";

const copy = {
  en: {
    deliverTo: "Deliver to",
    search: "Search restaurants or cuisines",
    useLocation: "Near me",
    locating: "Finding you…",
    locationFailed: "Couldn't get your location. Showing distance from the area centre.",
    freeDelivery: "Free delivery",
    openNow: "Open now",
    topRatedChip: "Rating 4.0+",
    sortBest: "Sort: Recommended",
    sortRating: "Sort: Top rated",
    all: "All",
    closed: "Closed",
    delivery: (fee: string) => `Delivery ${fee}`,
    minimum: (amount: string) => `Min ${amount}`,
    km: (km: string) => `${km} km`,
    topRated: "Top rated near you",
    topRatedLead: "What people in your area rate highest",
    allRestaurants: (count: number) => `All restaurants (${count})`,
    empty: "No restaurants match yet. Try another filter.",
    noneYet: "Restaurants in this area are joining soon.",
    footer: "Orders, delivery and support are by each restaurant. Prices are set by the restaurant.",
    language: "عربي",
    otherAreas: "Change area"
  },
  ar: {
    deliverTo: "التوصيل إلى",
    search: "ابحث عن مطعم أو مطبخ",
    useLocation: "بالقرب مني",
    locating: "جارٍ تحديد موقعك…",
    locationFailed: "تعذّر تحديد موقعك. نعرض المسافة من وسط المنطقة.",
    freeDelivery: "توصيل مجاني",
    openNow: "مفتوح الآن",
    topRatedChip: "تقييم 4.0+",
    sortBest: "الترتيب: المقترح",
    sortRating: "الترتيب: الأعلى تقييماً",
    all: "الكل",
    closed: "مغلق",
    delivery: (fee: string) => `التوصيل ${fee}`,
    minimum: (amount: string) => `الحد الأدنى ${amount}`,
    km: (km: string) => `${km} كم`,
    topRated: "الأعلى تقييماً بالقرب منك",
    topRatedLead: "المطاعم الأعلى تقييماً في منطقتك",
    allRestaurants: (count: number) => `كل المطاعم (${count})`,
    empty: "لا توجد مطاعم مطابقة. جرّب فلتراً آخر.",
    noneYet: "المطاعم في هذه المنطقة تنضم قريباً.",
    footer: "الطلب والتوصيل والدعم من كل مطعم مباشرة. الأسعار يحددها المطعم.",
    language: "English",
    otherAreas: "تغيير المنطقة"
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
  const [query, setQuery] = useState("");
  const [freeOnly, setFreeOnly] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const [ratedOnly, setRatedOnly] = useState(false);
  const [byRating, setByRating] = useState(false);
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
    // ?cuisine= carried over from the area picker's "What are you craving?" row.
    const wanted = new URLSearchParams(window.location.search).get("cuisine");
    if (wanted && isEatsCuisineTag(wanted)) {
      queueMicrotask(() => setCuisine(wanted));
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
    if (customer) {
      setCustomer(null);
      return;
    }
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
    return EATS_CUISINE_TAGS.filter((tag) => present.has(tag));
  }, [listings]);

  const ranked = useMemo(() => rankListings(listings, { now, distanceOf }), [listings, now, distanceOf]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = ranked.filter(
      (listing) =>
        (!cuisine || listing.cuisine_tags.includes(cuisine)) &&
        (!freeOnly || !listing.delivery_fee) &&
        (!openOnly || isListingOpen(listing, now)) &&
        (!ratedOnly || (listing.average_rating ?? 0) >= 4) &&
        (!needle ||
          [listing.name, listing.name_ar ?? "", ...listing.cuisine_tags.flatMap((tag) => [
            cuisineLabel(tag, "en") ?? "",
            cuisineLabel(tag, "ar") ?? ""
          ])].some((text) => text.toLowerCase().includes(needle)))
    );
    // Stable sort keeps open-first and distance order among equal ratings.
    return byRating
      ? [...filtered].sort((a, b) => (b.average_rating ?? 0) - (a.average_rating ?? 0))
      : filtered;
  }, [ranked, cuisine, freeOnly, openOnly, ratedOnly, byRating, query, now]);

  const filtering = Boolean(cuisine || freeOnly || openOnly || ratedOnly || byRating || query.trim());
  const topRated = useMemo(
    () =>
      ranked
        .filter((listing) => (listing.average_rating ?? 0) >= 4 && listing.rating_count >= 3)
        .sort((a, b) => (b.average_rating ?? 0) - (a.average_rating ?? 0))
        .slice(0, 8),
    [ranked]
  );

  // A few restaurants fit on one screen: skip the cuisine rail and filter chips
  // so the restaurants themselves sit near the top.
  const compact = listings.length <= 3;
  const source = eatsAttributionSource(area.slug);
  const href = (listing: EatsListing) => `/r/${encodeURIComponent(listing.slug)}?src=${source}`;
  const rating = (listing: EatsListing) =>
    listing.average_rating !== null && listing.rating_count > 0 ? (
      <span className="inline-flex items-center gap-0.5 font-semibold text-ink">
        <span className="text-saffron">★</span>
        {listing.average_rating.toFixed(1)}
        <span className="font-normal text-ink/50">({listing.rating_count})</span>
      </span>
    ) : null;

  return (
    <div dir={direction} lang={language} className="mx-auto w-full max-w-3xl pb-16">
      <header className="sticky top-0 z-20 bg-linen/95 px-4 pb-3 pt-3 backdrop-blur">
        <div className="flex items-center gap-2">
          <Link
            href="/eats"
            aria-label={t.otherAreas}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-ink/10 bg-white text-ink"
          >
            <Icon name="back" />
          </Link>
          <Link href="/eats" className="flex min-w-0 flex-1 items-center gap-1 text-ink">
            <span className="shrink-0 text-sm text-ink/60">{t.deliverTo}</span>
            <span className="truncate text-base font-bold">{areaName(area, language)}</span>
            <Icon name="down" className="h-4 w-4 shrink-0 text-leaf" />
          </Link>
          <button
            type="button"
            onClick={switchLanguage}
            className="shrink-0 rounded-full border border-ink/10 bg-white px-3 py-2 text-sm font-medium text-ink"
          >
            {t.language}
          </button>
        </div>
        <label className="mt-3 flex items-center gap-2 rounded-full border border-ink/10 bg-white px-4 py-2.5 text-ink/50 focus-within:border-leaf">
          <Icon name="search" className="h-5 w-5 shrink-0" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t.search}
            aria-label={t.search}
            className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink/45"
          />
        </label>
      </header>

      <div className="px-4">
        <div className="mt-2">
          <ValueBanners language={language} />
        </div>

        {cuisines.length > 1 && !compact ? (
          <div className="-mx-4 mt-6 flex gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
            <CuisineCircle tag={null} label={t.all} active={cuisine === null} onClick={() => setCuisine(null)} />
            {cuisines.map((tag) => (
              <CuisineCircle
                key={tag}
                tag={tag}
                label={cuisineLabel(tag, language) ?? tag}
                active={cuisine === tag}
                onClick={() => setCuisine(cuisine === tag ? null : tag)}
              />
            ))}
          </div>
        ) : null}

        {compact ? null : (
          <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            <Chip active={byRating} onClick={() => setByRating((value) => !value)}>
              ⇅ {byRating ? t.sortRating : t.sortBest}
            </Chip>
            <Chip active={Boolean(customer)} onClick={locate}>
              <Icon name="locate" className="h-4 w-4" />
              {locationState === "locating" ? t.locating : t.useLocation}
            </Chip>
            <Chip active={openOnly} onClick={() => setOpenOnly((value) => !value)}>{t.openNow}</Chip>
            <Chip active={freeOnly} onClick={() => setFreeOnly((value) => !value)}>{t.freeDelivery}</Chip>
            <Chip active={ratedOnly} onClick={() => setRatedOnly((value) => !value)}>★ {t.topRatedChip}</Chip>
          </div>
        )}
        {locationState === "failed" ? <p className="mt-2 text-xs text-ink/60">{t.locationFailed}</p> : null}
      </div>

      {!filtering && topRated.length >= 3 ? (
        <section className="mt-6 bg-[#efe6d8] px-4 py-5">
          <h2 className="text-lg font-bold text-ink">{t.topRated}</h2>
          <p className="text-sm text-ink/60">{t.topRatedLead}</p>
          <ul className="-mx-4 mt-3 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            {topRated.map((listing) => (
              <li key={listing.id} className="w-64 shrink-0 snap-start">
                <a href={href(listing)} className="flex items-center gap-3 rounded-2xl bg-white p-2 shadow-soft">
                  <Thumb listing={listing} className="h-16 w-16" />
                  <span className="min-w-0 flex-1">
                    <span dir="auto" className="block truncate font-semibold text-ink">{listingName(listing, language)}</span>
                    <span className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-ink/70">
                      {rating(listing)}
                      <Distance km={distanceOf ? distanceOf(listing) : Number(listing.distance_km)} label={t.km} />
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="px-4">
        <h2 className="mt-6 text-lg font-bold text-ink">{t.allRestaurants(visible.length)}</h2>
        <ul className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                <a href={href(listing)} className="flex gap-3">
                  <div className="relative shrink-0">
                    <Thumb listing={listing} className={`h-28 w-28 ${open ? "" : "grayscale"}`} />
                    {!open ? (
                      <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-ink/55 text-sm font-semibold text-white">
                        {t.closed}
                      </span>
                    ) : fee === 0 ? (
                      <span className="absolute bottom-1.5 start-1.5 rounded-md bg-[#c8f25b] px-1.5 py-0.5 text-[11px] font-bold text-ink">
                        {t.freeDelivery}
                      </span>
                    ) : null}
                  </div>
                  <div className={`min-w-0 flex-1 py-1 ${open ? "" : "opacity-60"}`}>
                    <h3 dir="auto" className="truncate text-base font-semibold text-ink">{listingName(listing, language)}</h3>
                    <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm text-ink/70">
                      {rating(listing)}
                      {rating(listing) && km >= 0.1 ? <span aria-hidden="true">•</span> : null}
                      <Distance km={km} label={t.km} />
                    </p>
                    <p className={`mt-0.5 text-sm ${fee === 0 ? "font-semibold text-leaf" : "text-ink/70"}`}>
                      {fee === 0 ? t.freeDelivery : t.delivery(money(fee, language))}
                    </p>
                    {tags ? <p className="mt-1 truncate text-sm text-ink/55">{tags}</p> : null}
                    {listing.minimum_order_amount ? (
                      <p className="mt-1.5 inline-block rounded-md bg-mint px-2 py-0.5 text-xs font-medium text-leaf">
                        {t.minimum(money(listing.minimum_order_amount, language))}
                      </p>
                    ) : null}
                  </div>
                </a>
              </li>
            );
          })}
        </ul>

        {visible.length === 0 ? (
          <p className="mt-8 rounded-3xl bg-white p-6 text-center text-sm text-ink/60 shadow-soft">
            {listings.length === 0 ? t.noneYet : t.empty}
          </p>
        ) : null}

        <footer className="mt-10 border-t border-ink/10 pt-4 text-xs text-ink/60">
          <p>{t.footer}</p>
          <Link href="/eats" className="mt-2 inline-block font-medium text-leaf">
            {t.otherAreas}
          </Link>
        </footer>
      </section>
    </div>
  );
}

/** Cover photo with the logo badged on it (talabat style); logo alone or a tinted emoji tile otherwise. */
function Thumb({ listing, className }: { listing: EatsListing; className: string }) {
  const image = listing.cover_image_url ?? listing.logo_url;
  const emoji = CUISINE_EMOJI[listing.cuisine_tags[0] ?? ""] ?? "🍴";
  return (
    <span className={`relative block overflow-hidden rounded-2xl bg-mint ${className}`}>
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element -- stored URLs; no per-card image optimisation cost.
        <img src={image} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
      ) : (
        <span aria-hidden="true" className="flex h-full w-full items-center justify-center text-4xl">{emoji}</span>
      )}
      {listing.cover_image_url && listing.logo_url ? (
        // eslint-disable-next-line @next/next/no-img-element -- see above.
        <img
          src={listing.logo_url}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute start-1.5 top-1.5 h-9 w-9 rounded-lg border-2 border-white bg-white object-cover"
        />
      ) : null}
    </span>
  );
}

/** "1.2 km"; nothing under 100 m, where "0.0 km" reads like an error. */
function Distance({ km, label }: { km: number; label: (km: string) => string }) {
  return km >= 0.1 ? <span>{label(km.toFixed(1))}</span> : null;
}

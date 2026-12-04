"use client";

import { useEffect, useState } from "react";
import {
  EATS_CUISINE_TAGS,
  EATS_LANGUAGE_STORAGE_KEY,
  areaName,
  cuisineLabel,
  type EatsArea,
  type EatsLanguage
} from "@/lib/eats";
import { haversineKm } from "@/lib/geo";
import { CuisineCircle, Icon, ValueBanners } from "@/components/eats/eats-ui";

const copy = {
  en: {
    title: "Hungry? Order from restaurants near you",
    lead: "In-store prices, no service fee, delivered by the restaurant itself.",
    where: "Where should we deliver?",
    useLocation: "Detect my location",
    useLocationHint: "Finds the nearest area. Stays on your phone.",
    locating: "Finding you…",
    failed: "Couldn't get your location. Pick your area below.",
    pick: "Choose your area",
    craving: "What are you craving?",
    cravingPicked: (label: string) => `Areas with ${label}`,
    none: "WhatsOrder Eats is coming to your area soon.",
    how: "How it works",
    steps: [
      ["Pick your area", "See every restaurant that delivers to you."],
      ["Order from the menu", "Same prices you'd pay at the counter."],
      ["The restaurant delivers", "Updates come straight from them on WhatsApp."]
    ],
    ownerTitle: "Own a restaurant or cafe?",
    ownerLead: "List on WhatsOrder Eats with no commission.",
    ownerCta: "Learn more",
    language: "عربي"
  },
  ar: {
    title: "جوعان؟ اطلب من مطاعم قريبة منك",
    lead: "بأسعار المطعم، بدون رسوم خدمة، والمطعم نفسه يوصّل.",
    where: "وين نوصّل طلبك؟",
    useLocation: "حدّد موقعي تلقائياً",
    useLocationHint: "نجد أقرب منطقة. موقعك يبقى على هاتفك.",
    locating: "جارٍ تحديد موقعك…",
    failed: "تعذّر تحديد موقعك. اختر منطقتك من القائمة.",
    pick: "اختر منطقتك",
    craving: "شو نفسك تاكل؟",
    cravingPicked: (label: string) => `مناطق فيها ${label}`,
    none: "WhatsOrder Eats قادم إلى منطقتك قريباً.",
    how: "كيف يعمل",
    steps: [
      ["اختر منطقتك", "شاهد كل المطاعم التي توصّل إليك."],
      ["اطلب من المنيو", "نفس الأسعار التي تدفعها في المطعم."],
      ["المطعم يوصّل", "التحديثات تصلك منهم مباشرة على واتساب."]
    ],
    ownerTitle: "عندك مطعم أو كافيه؟",
    ownerLead: "انضم إلى WhatsOrder Eats بدون عمولة.",
    ownerCta: "اعرف المزيد",
    language: "English"
  }
} as const;

export function EatsAreaPicker({
  areas,
  cuisinesByArea
}: {
  areas: EatsArea[];
  /** Area slug -> cuisine tags its listed restaurants serve. */
  cuisinesByArea: Record<string, string[]>;
}) {
  const [language, setLanguage] = useState<EatsLanguage>("en");
  const [state, setState] = useState<"idle" | "locating" | "failed">("idle");
  const [cuisine, setCuisine] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(EATS_LANGUAGE_STORAGE_KEY) === "ar") {
        queueMicrotask(() => setLanguage("ar"));
      }
    } catch {
      // Storage blocked: stay in English.
    }
  }, []);

  function switchLanguage() {
    const next = language === "ar" ? "en" : "ar";
    setLanguage(next);
    try {
      window.localStorage.setItem(EATS_LANGUAGE_STORAGE_KEY, next);
    } catch {
      // Ignore.
    }
  }

  const areaHref = (slug: string) => `/eats/${slug}${cuisine ? `?cuisine=${cuisine}` : ""}`;

  // Nearest area centre, in the browser. Nothing is sent to the server.
  function locate() {
    if (!("geolocation" in navigator) || areas.length === 0) {
      setState("failed");
      return;
    }
    setState("locating");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        const nearest = [...areas].sort(
          (a, b) =>
            haversineKm(latitude, longitude, a.centre_lat, a.centre_lng) -
            haversineKm(latitude, longitude, b.centre_lat, b.centre_lng)
        )[0];
        window.location.assign(areaHref(nearest.slug));
      },
      () => setState("failed"),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 }
    );
  }

  const t = copy[language];
  const offered = new Set(Object.values(cuisinesByArea).flat());
  const cuisines = EATS_CUISINE_TAGS.filter((tag) => offered.has(tag));
  const shownAreas = cuisine ? areas.filter((area) => cuisinesByArea[area.slug]?.includes(cuisine)) : areas;
  const cuisineText = cuisine ? cuisineLabel(cuisine, language) : null;

  return (
    <div dir={language === "ar" ? "rtl" : "ltr"} lang={language} className="mx-auto w-full max-w-3xl px-4 pb-16">
      <header className="flex items-center justify-between gap-3 py-4">
        <span className="flex items-center gap-2 text-base font-bold text-ink">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-leaf text-white">
            <Icon name="pin" className="h-4 w-4" />
          </span>
          WhatsOrder <span className="text-leaf">Eats</span>
        </span>
        <button
          type="button"
          onClick={switchLanguage}
          className="rounded-full border border-ink/15 bg-white px-3 py-1.5 text-sm font-medium text-ink"
        >
          {t.language}
        </button>
      </header>

      <section className="overflow-hidden rounded-[2rem] bg-gradient-to-br from-leaf to-[#145c3d] p-5 pb-4 text-white sm:p-8 sm:pb-6">
        <h1 className="max-w-md text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">{t.title}</h1>
        <p className="mt-2 max-w-md text-sm text-white/85">{t.lead}</p>

        {areas.length > 0 ? (
          <div className="mt-5 rounded-3xl bg-white p-2 text-ink shadow-soft">
            <p className="px-3 pb-1 pt-2 text-sm font-semibold">{t.where}</p>
            <button
              type="button"
              onClick={locate}
              disabled={state === "locating"}
              className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-start hover:bg-mint disabled:opacity-60"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-mint text-leaf">
                <Icon name="locate" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{state === "locating" ? t.locating : t.useLocation}</span>
                <span className="block text-xs text-ink/60">{t.useLocationHint}</span>
              </span>
              <Icon name="chevron" className="h-5 w-5 text-leaf" />
            </button>
            {state === "failed" ? <p className="px-3 pb-2 text-xs text-ink/60">{t.failed}</p> : null}
          </div>
        ) : null}
      </section>

      <div className="mt-6">
        <ValueBanners language={language} />
      </div>

      {areas.length === 0 ? (
        <p className="mt-8 rounded-3xl bg-white p-6 text-center text-sm text-ink/60 shadow-soft">{t.none}</p>
      ) : (
        <>
          {cuisines.length > 1 ? (
            <>
              <h2 className="mt-8 text-lg font-bold text-ink">{t.craving}</h2>
              <div className="-mx-4 mt-3 flex gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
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
            </>
          ) : null}

          <h2 id="areas" className="mt-8 text-lg font-bold text-ink">
            {cuisineText ? t.cravingPicked(cuisineText) : t.pick}
          </h2>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {shownAreas.map((area) => (
              <li key={area.slug}>
                <a
                  href={areaHref(area.slug)}
                  className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 text-ink shadow-soft transition hover:ring-2 hover:ring-leaf/30"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-mint text-leaf">
                    <Icon name="pin" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{areaName(area, language)}</span>
                    <span className="block text-xs text-ink/60">
                      {language === "ar" && area.city_ar ? area.city_ar : area.city}
                    </span>
                  </span>
                  <Icon name="chevron" className="h-5 w-5 text-ink/40" />
                </a>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2 className="mt-10 text-lg font-bold text-ink">{t.how}</h2>
      <ol className="mt-3 divide-y divide-ink/10 rounded-2xl bg-white px-4 shadow-soft">
        {t.steps.map(([title, body], index) => (
          <li key={title} className="flex items-center gap-3 py-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-leaf text-sm font-bold text-white">
              {index + 1}
            </span>
            <span className="min-w-0">
              <span className="block font-semibold text-ink">{title}</span>
              <span className="block text-sm text-ink/65">{body}</span>
            </span>
          </li>
        ))}
      </ol>

      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- full load into the marketing page; next/link would add ~4 kB to this bundle. */}
      <a href="/" className="mt-10 flex items-center gap-4 rounded-3xl bg-ink p-5 text-white">
        <span aria-hidden="true" className="text-3xl">🧑‍🍳</span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold">{t.ownerTitle}</span>
          <span className="block text-sm text-white/75">{t.ownerLead}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-saffron">
          {t.ownerCta}
          <Icon name="chevron" className="h-4 w-4" />
        </span>
      </a>
    </div>
  );
}

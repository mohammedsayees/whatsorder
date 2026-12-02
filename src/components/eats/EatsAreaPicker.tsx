"use client";

import { useEffect, useState } from "react";
import { EATS_LANGUAGE_STORAGE_KEY, areaName, type EatsArea, type EatsLanguage } from "@/lib/eats";
import { haversineKm } from "@/lib/geo";

const copy = {
  en: {
    title: "Order from restaurants near you",
    lead: "Same prices as in the restaurant. No service fee. The restaurant's own rider delivers.",
    useLocation: "Use my location",
    locating: "Finding you…",
    failed: "Couldn't get your location. Pick your area below.",
    pick: "Or pick your area",
    none: "WhatsOrder Eats is coming to your area soon.",
    language: "عربي"
  },
  ar: {
    title: "اطلب من مطاعم قريبة منك",
    lead: "نفس أسعار المطعم. بدون رسوم خدمة. يوصّل مندوب المطعم نفسه.",
    useLocation: "استخدم موقعي",
    locating: "جارٍ تحديد موقعك…",
    failed: "تعذّر تحديد موقعك. اختر منطقتك من القائمة.",
    pick: "أو اختر منطقتك",
    none: "WhatsOrder Eats قادم إلى منطقتك قريباً.",
    language: "English"
  }
} as const;

export function EatsAreaPicker({ areas }: { areas: EatsArea[] }) {
  const [language, setLanguage] = useState<EatsLanguage>("en");
  const [state, setState] = useState<"idle" | "locating" | "failed">("idle");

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
        window.location.assign(`/eats/${nearest.slug}`);
      },
      () => setState("failed"),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 }
    );
  }

  const t = copy[language];

  return (
    <div dir={language === "ar" ? "rtl" : "ltr"} lang={language} className="mx-auto w-full max-w-3xl px-4 pb-16">
      <header className="flex items-center justify-between gap-3 py-4">
        <span className="text-sm font-semibold text-leaf">WhatsOrder Eats</span>
        <button
          type="button"
          onClick={switchLanguage}
          className="rounded-full border border-ink/15 px-3 py-1 text-sm font-medium text-ink"
        >
          {t.language}
        </button>
      </header>
      <h1 className="text-2xl font-bold leading-tight text-ink">{t.title}</h1>
      <p className="mt-2 text-sm text-ink/70">{t.lead}</p>

      {areas.length === 0 ? (
        <p className="mt-8 text-sm text-ink/60">{t.none}</p>
      ) : (
        <>
          <button
            type="button"
            onClick={locate}
            disabled={state === "locating"}
            className="mt-6 w-full rounded-full bg-leaf px-4 py-3 font-semibold text-white disabled:opacity-60 sm:w-auto"
          >
            {state === "locating" ? t.locating : t.useLocation}
          </button>
          {state === "failed" ? <p className="mt-2 text-xs text-ink/60">{t.failed}</p> : null}

          <h2 className="mt-8 text-sm font-semibold text-ink/70">{t.pick}</h2>
          <ul className="mt-2 grid gap-2">
            {areas.map((area) => (
              <li key={area.slug}>
                <a
                  href={`/eats/${area.slug}`}
                  className="flex items-center justify-between rounded-2xl border border-ink/10 bg-white px-4 py-3 text-ink shadow-soft"
                >
                  <span className="font-medium">{areaName(area, language)}</span>
                  <span className="text-sm text-ink/60">
                    {language === "ar" && area.city_ar ? area.city_ar : area.city}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

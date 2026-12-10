"use client";

import { useEffect, useState } from "react";
import { Download, Share, Smartphone } from "lucide-react";

// Staff page as an app: the per-staff manifest (staff/[token]/manifest.webmanifest)
// makes the installed icon open this person's own page. This card is how staff
// find out they can install it. Hidden once installed, or for a while after
// "Not now".

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export const STAFF_INSTALL_DISMISS_KEY = "staff-install-dismissed-at";
const DISMISS_DAYS = 14;

type Platform = "ios" | "other";

export function InstallStaffAppCard() {
  const [ready, setReady] = useState(false);
  const [hidden, setHidden] = useState(true);
  const [platform, setPlatform] = useState<Platform>("other");
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    let dismissedRecently = false;
    try {
      const at = Number(window.localStorage.getItem(STAFF_INSTALL_DISMISS_KEY));
      dismissedRecently = Number.isFinite(at) && at > 0 && Date.now() - at < DISMISS_DAYS * 86_400_000;
    } catch {
      dismissedRecently = false;
    }
    const ua = window.navigator.userAgent;
    // iPadOS reports a Mac UA; the touch check catches it.
    const ios = /iphone|ipad|ipod/i.test(ua) || (ua.includes("Mac") && window.navigator.maxTouchPoints > 1);
    setPlatform(ios ? "ios" : "other");
    setHidden(standalone || dismissedRecently);
    setReady(true);

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setHidden(true);
      setInstallEvent(null);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!ready || hidden) return null;

  async function install() {
    if (!installEvent) {
      setShowSteps((current) => !current);
      return;
    }
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    // The event is single-use.
    setInstallEvent(null);
    if (choice.outcome === "accepted") setHidden(true);
    else setShowSteps(true);
  }

  function later() {
    try {
      window.localStorage.setItem(STAFF_INSTALL_DISMISS_KEY, String(Date.now()));
    } catch {
      // Private mode: just hide it for now.
    }
    setHidden(true);
  }

  return (
    <section aria-label="Install the staff app" className="mt-4 rounded-lg border border-leaf/30 bg-mint p-4 shadow-sm">
      <h2 className="flex items-center gap-2 font-black text-leaf">
        <Smartphone size={18} /> Get the staff app
      </h2>
      <p className="mt-1 text-sm text-stone-700">
        Add this page to your home screen. It opens like an app, straight to your page, with no link to find.
      </p>

      {platform === "ios" ? (
        <p className="mt-3 rounded-lg bg-white p-3 text-sm text-stone-700">
          In Safari, tap <Share aria-label="Share" className="inline" size={14} /> <strong>Share</strong>, then{" "}
          <strong>Add to Home Screen</strong>.
        </p>
      ) : (
        <>
          <div className="mt-3 flex items-center gap-3">
            <button
              className="focus-ring inline-flex items-center gap-2 rounded-lg bg-leaf px-4 py-2 text-sm font-black text-white"
              onClick={install}
              type="button"
            >
              <Download size={16} /> Install app
            </button>
            <button className="focus-ring text-sm font-bold text-stone-500 underline" onClick={later} type="button">
              Not now
            </button>
          </div>
          {showSteps ? (
            <p className="mt-3 rounded-lg bg-white p-3 text-sm text-stone-700" role="status">
              Tap the <strong>⋮</strong> menu at the top of Chrome, then <strong>Install app</strong> or{" "}
              <strong>Add to Home screen</strong>.
            </p>
          ) : null}
        </>
      )}
      {platform === "ios" ? (
        <button className="focus-ring mt-2 text-sm font-bold text-stone-500 underline" onClick={later} type="button">
          Not now
        </button>
      ) : null}
    </section>
  );
}

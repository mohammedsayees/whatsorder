"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Download, ExternalLink, HelpCircle, Share, Smartphone } from "lucide-react";
import { type InstallContext, installContext } from "@/lib/install-context";

// "Install this as an app" card, shared by the staff page and the dashboard.
// - Chrome/Edge/Samsung hand the page an install prompt only sometimes (not
//   when the app is already installed, after a recent "Cancel", or before the
//   page has settled). The button says "Install app" only while it really
//   installs; otherwise "How to install" shows the menu steps.
// - Inside WhatsApp/Instagram/Facebook's built-in browser nothing can be
//   installed: it says to open the page in Chrome (Safari on iPhone) first.
// - Already installed (the manifest lists itself in related_applications):
//   it says to open the app from the home screen instead.
// Hidden when opened as the app, or for a while after "Not now".

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type NavigatorWithInstalledApps = Navigator & {
  getInstalledRelatedApps?: () => Promise<Array<{ platform: string; url?: string }>>;
  standalone?: boolean;
};

const DISMISS_DAYS = 14;

export type InstallAppCardProps = {
  /** Accessible name of the card, e.g. "Install the staff app". */
  label: string;
  title: string;
  description: React.ReactNode;
  /** The home-screen name, for "Open <appName> from your home screen". */
  appName: string;
  /** localStorage key remembering "Not now". */
  dismissKey: string;
  /** Shown when the browser offers no install prompt. */
  menuSteps: React.ReactNode;
  className?: string;
};

export function InstallAppCard({
  label,
  title,
  description,
  appName,
  dismissKey,
  menuSteps,
  className = "mt-4"
}: InstallAppCardProps) {
  const [ready, setReady] = useState(false);
  const [hidden, setHidden] = useState(true);
  const [context, setContext] = useState<InstallContext>("browser");
  const [installed, setInstalled] = useState(false);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    const nav = window.navigator as NavigatorWithInstalledApps;
    const standalone = window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
    let dismissedRecently = false;
    try {
      const at = Number(window.localStorage.getItem(dismissKey));
      dismissedRecently = Number.isFinite(at) && at > 0 && Date.now() - at < DISMISS_DAYS * 86_400_000;
    } catch {
      dismissedRecently = false;
    }
    setContext(installContext(nav.userAgent, nav.maxTouchPoints));
    setHidden(standalone || dismissedRecently);
    setReady(true);

    let cancelled = false;
    // Chrome (Android, and desktop) reports an installed app whose manifest
    // lists itself. Elsewhere this is missing or returns nothing.
    if (!standalone && typeof nav.getInstalledRelatedApps === "function") {
      nav
        .getInstalledRelatedApps()
        .then((apps) => {
          if (!cancelled && apps.some((app) => app.platform === "webapp")) setInstalled(true);
        })
        .catch(() => undefined);
    }

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
      // A prompt means it is not installed (anymore).
      setInstalled(false);
    };
    const onInstalled = () => {
      setHidden(true);
      setInstallEvent(null);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      cancelled = true;
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [dismissKey]);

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
      window.localStorage.setItem(dismissKey, String(Date.now()));
    } catch {
      // Private mode: just hide it for now.
    }
    setHidden(true);
  }

  const notNow = (
    <button className="focus-ring text-sm font-bold text-stone-500 underline" onClick={later} type="button">
      Not now
    </button>
  );
  const note = "mt-3 rounded-lg bg-white p-3 text-sm text-stone-700";

  let body: React.ReactNode;
  if (installed && !installEvent) {
    body = (
      <>
        <p className={`${note} flex items-start gap-2`} role="status">
          <CheckCircle2 aria-hidden className="mt-0.5 shrink-0 text-leaf" size={16} />
          <span>
            Already installed on this device. Open <strong>{appName}</strong> from your home screen or app list.
          </span>
        </p>
        <div className="mt-2">{notNow}</div>
      </>
    );
  } else if (context === "android-in-app" || context === "ios-in-app") {
    const browser = context === "ios-in-app" ? "Safari" : "Chrome";
    body = (
      <>
        <p className={`${note} flex items-start gap-2`} role="status">
          <ExternalLink aria-hidden className="mt-0.5 shrink-0 text-leaf" size={16} />
          <span>
            This page is open inside another app, which can&apos;t install apps. Tap the <strong>⋮</strong> or{" "}
            <strong>•••</strong> menu, choose <strong>Open in {browser}</strong>, and install it from there.
          </span>
        </p>
        <div className="mt-2">{notNow}</div>
      </>
    );
  } else if (context === "ios") {
    body = (
      <>
        <p className={note}>
          Tap <Share aria-label="Share" className="inline" size={14} /> <strong>Share</strong>, then{" "}
          <strong>Add to Home Screen</strong>.
        </p>
        <div className="mt-2">{notNow}</div>
      </>
    );
  } else {
    body = (
      <>
        <div className="mt-3 flex items-center gap-3">
          <button
            className="focus-ring inline-flex items-center gap-2 rounded-lg bg-leaf px-4 py-2 text-sm font-black text-white"
            onClick={install}
            type="button"
          >
            {installEvent ? <Download size={16} /> : <HelpCircle size={16} />}
            {installEvent ? "Install app" : "How to install"}
          </button>
          {notNow}
        </div>
        {showSteps ? (
          <p className={note} role="status">
            {menuSteps}
          </p>
        ) : null}
      </>
    );
  }

  return (
    <section aria-label={label} className={`${className} rounded-lg border border-leaf/30 bg-mint p-4 shadow-sm`}>
      <h2 className="flex items-center gap-2 font-black text-leaf">
        <Smartphone size={18} /> {title}
      </h2>
      <p className="mt-1 text-sm text-stone-700">{description}</p>
      {body}
    </section>
  );
}

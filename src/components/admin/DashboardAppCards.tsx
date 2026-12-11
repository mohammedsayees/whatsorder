"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, BellRing, Loader2, Share } from "lucide-react";
import {
  removeDashboardPushSubscriptionAction,
  saveDashboardPushSubscriptionAction
} from "@/app/admin/push-actions";
import { InstallAppCard } from "@/components/pwa/InstallAppCard";

// The dashboard as an app: "Get the dashboard app" (install) and "New order
// alerts" (Web Push through /dashboard-sw.js). Shown on the Orders page.

export const DASHBOARD_INSTALL_DISMISS_KEY = "dashboard-install-dismissed-at";
export const DASHBOARD_ALERTS_DISMISS_KEY = "dashboard-alerts-dismissed-at";
const ALERTS_DISMISS_DAYS = 14;

const WORKER = "/dashboard-sw.js";
const SCOPE = "/admin";
const REFRESHED_KEY = "dashboard-push-refreshed";

export function InstallDashboardAppCard() {
  return (
    <InstallAppCard
      appName="WhatsOrder"
      // Full-width row under the Orders header (a flex-wrap row).
      className="order-last basis-full"
      description="Open the dashboard from an icon on your phone, tablet or computer, in its own window, with no website to find."
      dismissKey={DASHBOARD_INSTALL_DISMISS_KEY}
      label="Install the dashboard app"
      menuSteps={
        <>
          On a phone, tap the <strong>⋮</strong> menu in Chrome, then <strong>Install app</strong> or{" "}
          <strong>Add to Home screen</strong>. On a computer, click the install icon at the right of the address bar
          in Chrome or Edge, or open the <strong>⋮</strong> menu and choose <strong>Install</strong>.
        </>
      }
      title="Get the dashboard app"
    />
  );
}

type AlertState = "checking" | "unsupported" | "ios-install" | "available" | "working" | "enabled" | "blocked" | "error";

function applicationServerKey(value: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  return new Uint8Array(bytes.buffer);
}

function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes("Mac") && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function dismissedRecently(): boolean {
  try {
    const at = Number(window.localStorage.getItem(DASHBOARD_ALERTS_DISMISS_KEY));
    return Number.isFinite(at) && at > 0 && Date.now() - at < ALERTS_DISMISS_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

/** Registers the dashboard worker and waits until it can take a subscription. */
async function register(): Promise<ServiceWorkerRegistration> {
  const registration = await navigator.serviceWorker.register(WORKER, { scope: SCOPE });
  if (registration.active) return registration;
  const worker = registration.installing ?? registration.waiting;
  if (worker) {
    await new Promise<void>((resolve) => {
      if (worker.state === "activated") return resolve();
      worker.addEventListener("statechange", () => {
        if (worker.state === "activated") resolve();
      });
    });
  }
  return registration;
}

/** "New order alerts": a notification on this device for every new online order. */
export function NewOrderAlertsCard({ publicKey, restaurantId }: { publicKey: string; restaurantId: string }) {
  const [state, setState] = useState<AlertState>("checking");
  const [message, setMessage] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function inspect() {
      setDismissed(dismissedRecently());
      const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      if (!supported) {
        // iPhone and iPad only offer push to home-screen apps.
        setState(isIos() && !isStandalone() ? "ios-install" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") {
        setState("blocked");
        return;
      }
      try {
        const registration = await navigator.serviceWorker.getRegistration(SCOPE);
        const subscription = await registration?.pushManager.getSubscription();
        if (subscription && Notification.permission === "granted") {
          // Refresh the saved copy (keys can rotate, rows expire), once per
          // browser session: the Orders page is opened all day long.
          let refreshed = false;
          try {
            refreshed = window.sessionStorage.getItem(REFRESHED_KEY) === `${restaurantId} ${subscription.endpoint}`;
          } catch {
            refreshed = false;
          }
          if (refreshed) {
            if (!cancelled) setState("enabled");
            return;
          }
          const saved = await saveDashboardPushSubscriptionAction(subscription.toJSON());
          if (saved.ok) {
            try {
              window.sessionStorage.setItem(REFRESHED_KEY, `${restaurantId} ${subscription.endpoint}`);
            } catch {
              // Private mode: refresh again next time.
            }
          }
          if (!cancelled) setState(saved.ok ? "enabled" : "available");
          return;
        }
        if (!cancelled) setState("available");
      } catch {
        if (!cancelled) setState("available");
      }
    }
    void inspect();
    return () => {
      cancelled = true;
    };
  }, [restaurantId]);

  async function enable() {
    setState("working");
    setMessage(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "blocked" : "available");
        return;
      }
      const registration = await register();
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          applicationServerKey: applicationServerKey(publicKey),
          userVisibleOnly: true
        }));
      const saved = await saveDashboardPushSubscriptionAction(subscription.toJSON());
      if (!saved.ok) {
        setMessage(saved.error);
        setState("error");
        return;
      }
      setState("enabled");
      // Show one right away so they know what it looks like.
      await registration.showNotification("New order alerts are on", {
        body: "You'll get an alert like this on this device for every new online order.",
        icon: "/icons/dashboard-icon-192.png",
        tag: "new-order-alerts-on"
      });
    } catch {
      setState("error");
    }
  }

  async function disable() {
    setState("working");
    setMessage(null);
    try {
      const registration = await navigator.serviceWorker.getRegistration(SCOPE);
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await removeDashboardPushSubscriptionAction(subscription.endpoint);
        await subscription.unsubscribe();
      }
      setState("available");
    } catch {
      setState("error");
    }
  }

  function later() {
    try {
      window.localStorage.setItem(DASHBOARD_ALERTS_DISMISS_KEY, String(Date.now()));
    } catch {
      // Private mode: just hide it for now.
    }
    setDismissed(true);
  }

  if (state === "checking" || state === "unsupported") return null;

  if (state === "enabled") {
    return (
      // Sits in the Orders header row: a full sentence here cost the order
      // list a whole line on short counter screens.
      <p
        className="flex shrink-0 items-center gap-1.5 text-xs font-bold text-leaf"
        title="New order alerts are on for this device"
      >
        <BellRing aria-hidden size={15} />
        <span className="sr-only sm:not-sr-only">Alerts on</span>
        <button
          className="focus-ring min-h-8 rounded px-1 text-xs font-bold text-stone-500 underline"
          onClick={disable}
          type="button"
        >
          Turn off<span className="sr-only"> new order alerts</span>
        </button>
      </p>
    );
  }

  // The offer itself can be put away; an iPhone hint or a blocked state too.
  if (dismissed && state !== "error") return null;

  return (
    <section aria-label="New order alerts" className="order-last basis-full rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
      <h2 className="flex items-center gap-2 font-black">
        {state === "blocked" ? <BellOff size={18} /> : <Bell size={18} />}
        New order alerts
      </h2>

      {state === "ios-install" ? (
        <p className="mt-1 text-sm text-stone-600">
          To get an alert for every new order on iPhone or iPad: tap{" "}
          <Share aria-label="Share" className="inline" size={14} /> <strong>Share</strong>, then{" "}
          <strong>Add to Home Screen</strong>. Open the dashboard from the new icon and turn alerts on there.
        </p>
      ) : state === "blocked" ? (
        <p className="mt-1 text-sm text-stone-600">
          Notifications are blocked for this site. Allow them in your browser or phone settings, then reload this page.
        </p>
      ) : (
        <>
          <p className="mt-1 text-sm text-stone-600">
            Get a notification on this device for every new online order, even when the dashboard is closed.
          </p>
          <div className="mt-3 flex items-center gap-3">
            <button
              className="focus-ring inline-flex items-center gap-2 rounded-lg bg-leaf px-4 py-2 text-sm font-black text-white disabled:opacity-60"
              disabled={state === "working"}
              onClick={enable}
              type="button"
            >
              {state === "working" ? <Loader2 className="animate-spin" size={16} /> : <Bell size={16} />}
              Turn on alerts
            </button>
            <button className="focus-ring text-sm font-bold text-stone-500 underline" onClick={later} type="button">
              Not now
            </button>
          </div>
          {state === "error" ? (
            <p className="mt-2 text-xs font-semibold text-rose-700" role="alert">
              {message ?? "Alerts could not be turned on. Please try again."}
            </p>
          ) : null}
        </>
      )}
      {state === "ios-install" || state === "blocked" ? (
        <button className="focus-ring mt-2 text-sm font-bold text-stone-500 underline" onClick={later} type="button">
          Not now
        </button>
      ) : null}
    </section>
  );
}

/** Both cards; alerts only when Web Push is configured on the server. */
export function DashboardAppCards({ pushPublicKey, restaurantId }: { pushPublicKey: string | null; restaurantId: string }) {
  return (
    <>
      <InstallDashboardAppCard />
      {pushPublicKey ? <NewOrderAlertsCard publicKey={pushPublicKey} restaurantId={restaurantId} /> : null}
    </>
  );
}

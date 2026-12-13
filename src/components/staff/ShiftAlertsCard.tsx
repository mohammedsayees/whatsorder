"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, BellRing, CheckCircle2, Loader2, Share } from "lucide-react";
import { removeStaffPushSubscriptionAction, saveStaffPushSubscriptionAction } from "@/app/staff/[token]/push-actions";

type State = "checking" | "unsupported" | "ios-install" | "available" | "working" | "enabled" | "blocked" | "error";

const WORKER = "/staff-sw.js";
const SCOPE = "/staff/";

function applicationServerKey(value: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  return new Uint8Array(bytes.buffer);
}

function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

async function register(token: string): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register(WORKER, { scope: SCOPE });
  // Subscribing needs an active worker; this page is inside /staff/, so
  // `ready` resolves with the staff worker once it is active.
  const ready = await navigator.serviceWorker.ready;
  // Tell the worker which page to open when a notification is tapped.
  ready.active?.postMessage({ type: "staff-page", path: `/staff/${token}` });
  return ready;
}

/**
 * Staff page: turn on push alerts for this phone. "Shift starts soon"
 * reminders when `minutes` is set; team alerts for linked owners/managers.
 */
export function ShiftAlertsCard({
  token,
  publicKey,
  minutes,
  teamAlerts = false
}: {
  token: string;
  publicKey: string;
  minutes: number | null;
  teamAlerts?: boolean;
}) {
  const [state, setState] = useState<State>("checking");
  const what = [
    minutes !== null ? `${minutes} minutes before each shift` : null,
    teamAlerts ? "for team alerts (late, no-show, leave and advance requests, …)" : null
  ]
    .filter(Boolean)
    .join(" and ");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function inspect() {
      const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      if (!supported) {
        setState(isIos() && !isStandalone() ? "ios-install" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") {
        setState("blocked");
        return;
      }
      try {
        const registration = await register(token);
        const subscription = await registration.pushManager.getSubscription();
        if (subscription && Notification.permission === "granted") {
          // Refresh the saved copy (keys can rotate).
          const saved = await saveStaffPushSubscriptionAction(token, subscription.toJSON());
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
  }, [token]);

  async function enable() {
    setState("working");
    setMessage(null);
    try {
      const registration = await register(token);
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "blocked" : "available");
        return;
      }
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          applicationServerKey: applicationServerKey(publicKey),
          userVisibleOnly: true
        }));
      const saved = await saveStaffPushSubscriptionAction(token, subscription.toJSON());
      if (!saved.ok) {
        setMessage(saved.error);
        setState("error");
        return;
      }
      setState("enabled");
      // Show one right away so they know what it looks like.
      await registration.showNotification(teamAlerts ? "Alerts are on" : "Shift alerts are on", {
        body: `You'll get an alert like this ${what}.`,
        icon: "/icons/staff-icon-192.png",
        tag: "shift-alerts-on"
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
        await removeStaffPushSubscriptionAction(token, subscription.endpoint);
        await subscription.unsubscribe();
      }
      setState("available");
    } catch {
      setState("error");
    }
  }

  if (state === "checking" || state === "unsupported") return null;

  return (
    <section className="mt-4 rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
      <h2 className="flex items-center gap-2 font-black">
        {state === "enabled" ? <BellRing size={18} /> : state === "blocked" ? <BellOff size={18} /> : <Bell size={18} />}
        {teamAlerts ? "Phone alerts" : "Shift alerts"}
      </h2>

      {state === "enabled" ? (
        <>
          <p className="mt-1 flex items-center gap-1 text-sm font-semibold text-leaf">
            <CheckCircle2 size={16} /> On for this phone. You&apos;ll get an alert {what}.
          </p>
          <button className="focus-ring mt-2 text-xs font-bold text-stone-500 underline" onClick={disable} type="button">
            Turn off
          </button>
        </>
      ) : state === "ios-install" ? (
        <p className="mt-1 text-sm text-stone-600">
          To get alerts on iPhone: tap <Share aria-label="Share" className="inline" size={14} />{" "}
          <strong>Share</strong>, then <strong>Add to Home Screen</strong>. Open your staff page from the new icon and
          turn alerts on there.
        </p>
      ) : state === "blocked" ? (
        <p className="mt-1 text-sm text-stone-600">
          Notifications are blocked for this site. Allow them in your phone&apos;s settings, then reload this page.
        </p>
      ) : (
        <>
          <p className="mt-1 text-sm text-stone-600">
            Get a notification on this phone {what}, as well as the WhatsApp message.
          </p>
          <button
            className="focus-ring mt-3 inline-flex items-center gap-2 rounded-lg bg-leaf px-4 py-2 text-sm font-black text-white disabled:opacity-60"
            disabled={state === "working"}
            onClick={enable}
            type="button"
          >
            {state === "working" ? <Loader2 className="animate-spin" size={16} /> : <Bell size={16} />}
            {teamAlerts ? "Turn on alerts" : "Turn on shift alerts"}
          </button>
          {state === "error" ? (
            <p className="mt-2 text-xs font-semibold text-rose-700" role="alert">
              {message ?? "Alerts could not be turned on. Please try again."}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}

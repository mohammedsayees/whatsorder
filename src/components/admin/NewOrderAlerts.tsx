"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { Bell, BellRing, CarFront, Volume2, VolumeX } from "lucide-react";
import { waitingLabel, type WaitingArrival } from "@/lib/car-arrival";
import { getRealtimeAccessTokenAction } from "@/app/admin/alerts/actions";
import type { NewOrderAlertState } from "@/lib/data";
import {
  parseOrderBroadcast,
  privateChannelConfig,
  restaurantOrdersTopic
} from "@/lib/realtime-topics";
import {
  createInitialSeenOrderIds,
  findUnseenOrderIds,
  rememberOrderIds
} from "@/lib/new-order-alerts";
import { publishNewOrderCount } from "@/lib/live-new-order-count";

const highlightDurationMs = 9_000;
const repeatIntervalMs = 18_000;
const crossTabDedupeWindowMs = 30_000;
const realtimeTokenRefreshIntervalMs = 30 * 60 * 1_000;
// Realtime delivers new orders instantly; polling only reconciles missed
// events. Poll slowly while the realtime channel is live, and fall back to a
// tighter interval only when it is not.
const reconcileIntervalLiveMs = 5 * 60 * 1_000;
// Matches the fast-pickup interval main adopted while realtime is unavailable.
const reconcileIntervalFallbackMs = 15_000;

type NewOrderAlertsContextValue = {
  highlightedOrderIds: ReadonlySet<string>;
  waitingArrivalsById: ReadonlyMap<string, WaitingArrival>;
  now: Date | null;
};

const NewOrderAlertsContext = createContext<NewOrderAlertsContextValue>({
  highlightedOrderIds: new Set(),
  waitingArrivalsById: new Map(),
  now: null
});

function arrivalOrderHref(orderId: string) {
  const id = encodeURIComponent(orderId);
  return `/admin/orders?status=active&q=${id}&highlight=${id}#order-${id}`;
}

type NewOrderAlertsProviderProps = {
  children: React.ReactNode;
  compact?: boolean;
  initialNewOrderAlertState: NewOrderAlertState;
  realtimeAccessToken: string | null;
  restaurantId: string;
};

type ToastMessage = {
  id: number;
  message: string;
};

async function createBrowserSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !anonKey) {
    return null;
  }

  // Realtime is progressive enhancement for the dashboard. Loading the SDK
  // after hydration keeps it out of every admin route's critical JS bundle.
  const { createClient } = await import("@supabase/supabase-js");

  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
}

// Background reads use a plain GET instead of a server action: Next.js runs a
// tab's server actions one at a time, so a poll would delay the status button
// staff just tapped.
async function fetchNewOrderAlertState(): Promise<NewOrderAlertState> {
  const response = await fetch("/admin/alerts/state", {
    cache: "no-store",
    credentials: "same-origin"
  });

  if (!response.ok) {
    throw new Error("New-order alert state is unavailable");
  }

  return (await response.json()) as NewOrderAlertState;
}

// Mirrors the server's refresh threshold in alerts/actions.ts. A token with
// more life than this would be handed straight back, so asking is wasted work.
const realtimeTokenRefreshLeadSeconds = 35 * 60;

function realtimeTokenNeedsRefresh(token: string | null) {
  if (!token) {
    return true;
  }

  try {
    const segment = (token.split(".")[1] ?? "").replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(window.atob(segment)) as { exp?: number };
    return (
      !payload.exp ||
      payload.exp <= Math.floor(Date.now() / 1000) + realtimeTokenRefreshLeadSeconds
    );
  } catch {
    return true;
  }
}

function storageBoolean(key: string) {
  try {
    return window.localStorage.getItem(key) === "true";
  } catch {
    return false;
  }
}

function setStorageBoolean(key: string, value: boolean) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Sound alerts remain usable for this tab when storage is unavailable.
  }
}

function claimCrossTabSound(restaurantId: string, orderId: string) {
  try {
    // Best-effort cross-tab dedupe. TODO: use a tab-leader lease if simultaneous
    // localStorage claims become noticeable at high order volumes.
    const key = `whatsorder-order-alert-claimed:${restaurantId}:${orderId}`;
    const previousClaim = Number(window.localStorage.getItem(key) ?? 0);
    const now = Date.now();

    if (now - previousClaim < crossTabDedupeWindowMs) {
      return false;
    }

    window.localStorage.setItem(key, String(now));
    return true;
  } catch {
    return true;
  }
}

async function playSynthesizedChime() {
  const AudioContextClass = window.AudioContext;

  if (!AudioContextClass) {
    return false;
  }

  const context = new AudioContextClass();

  try {
    if (context.state === "suspended") {
      await context.resume();
    }

    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.18, context.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.7);
    gain.connect(context.destination);

    const firstTone = context.createOscillator();
    firstTone.type = "sine";
    firstTone.frequency.setValueAtTime(740, context.currentTime);
    firstTone.connect(gain);
    firstTone.start(context.currentTime);
    firstTone.stop(context.currentTime + 0.28);

    const secondTone = context.createOscillator();
    secondTone.type = "sine";
    secondTone.frequency.setValueAtTime(988, context.currentTime + 0.25);
    secondTone.connect(gain);
    secondTone.start(context.currentTime + 0.25);
    secondTone.stop(context.currentTime + 0.7);

    window.setTimeout(() => {
      void context.close();
    }, 900);
    return true;
  } catch {
    void context.close();
    return false;
  }
}

export function NewOrderAlertsProvider({
  children,
  compact = false,
  initialNewOrderAlertState,
  realtimeAccessToken,
  restaurantId
}: NewOrderAlertsProviderProps) {
  const router = useRouter();
  const [supabase, setSupabase] = useState<SupabaseClient | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pendingOrderIdsRef = useRef(
    new Set(initialNewOrderAlertState.pendingOrderIds)
  );
  // Pending orders present at startup have not been acknowledged on this device.
  // The first reconciliation must surface them instead of silently marking them seen.
  const seenOrderIdsRef = useRef(createInitialSeenOrderIds());
  const highlightTimersRef = useRef(new Map<string, number>());
  const soundEnabledRef = useRef(false);
  const alertRefreshPromiseRef = useRef<Promise<{
    state: NewOrderAlertState;
    surfacedOrderCount: number;
  }> | null>(null);
  const realtimeAccessRefreshRef = useRef<Promise<void> | null>(null);
  const activeRealtimeAccessTokenRef = useRef(realtimeAccessToken);
  const toastSequenceRef = useRef(0);
  const [highlightedOrderIds, setHighlightedOrderIds] = useState<Set<string>>(new Set());
  const [waitingArrivals, setWaitingArrivals] = useState<WaitingArrival[]>(
    initialNewOrderAlertState.waitingArrivals ?? []
  );
  // Arrivals already announced; only newcomers get a toast and a chime.
  // Payments already shown when the page loaded are not re-announced.
  const knownOnlinePaymentIdsRef = useRef(
    new Set((initialNewOrderAlertState.recentOnlinePayments ?? []).map((payment) => payment.id))
  );
  const knownArrivalIdsRef = useRef(
    new Set((initialNewOrderAlertState.waitingArrivals ?? []).map((arrival) => arrival.id))
  );
  const [now, setNow] = useState<Date | null>(null);
  const [newOrderCount, setNewOrderCount] = useState(
    initialNewOrderAlertState.newOrderCount
  );
  // Share the live count so dashboard widgets don't contradict this badge.
  useEffect(() => {
    publishNewOrderCount(newOrderCount);
  }, [newOrderCount]);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [repeatEnabled, setRepeatEnabled] = useState(false);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [connectionState, setConnectionState] = useState<"connecting" | "live" | "offline">(
    restaurantId && realtimeAccessToken ? "connecting" : "offline"
  );
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [activeRealtimeAccessToken, setActiveRealtimeAccessToken] =
    useState(realtimeAccessToken);
  const soundStorageKey = `whatsorder-sound-alerts:${restaurantId}`;
  const repeatStorageKey = `whatsorder-repeat-order-alerts:${restaurantId}`;

  useEffect(() => {
    let active = true;

    void createBrowserSupabaseClient()
      .then((client) => {
        if (active) {
          setSupabase(client);
          if (!client) {
            setConnectionState("offline");
          }
        }
      })
      .catch(() => {
        if (active) {
          setConnectionState("offline");
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const highlightTimers = highlightTimersRef.current;
    const initializationTimer = window.setTimeout(() => {
      const storedSoundEnabled = storageBoolean(soundStorageKey);
      soundEnabledRef.current = storedSoundEnabled;
      setSoundEnabled(storedSoundEnabled);
      setRepeatEnabled(storageBoolean(repeatStorageKey));
    }, 0);
    audioRef.current = new Audio("/sounds/new-order.mp3");
    audioRef.current.preload = "auto";

    return () => {
      window.clearTimeout(initializationTimer);
      for (const timer of highlightTimers.values()) {
        window.clearTimeout(timer);
      }
      highlightTimers.clear();

      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [repeatStorageKey, soundStorageKey]);

  const showToast = useCallback((message: string) => {
    toastSequenceRef.current += 1;
    const nextToast = { id: toastSequenceRef.current, message };
    setToast(nextToast);

    window.setTimeout(() => {
      setToast((current) => (current?.id === nextToast.id ? null : current));
    }, 6_000);
  }, []);

  const playAlertSound = useCallback(async () => {
    const audio = audioRef.current;

    if (audio) {
      try {
        audio.currentTime = 0;
        await audio.play();
        setSoundBlocked(false);
        return true;
      } catch {
        // A custom file may be missing, or the browser may require another user gesture.
      }
    }

    const fallbackPlayed = await playSynthesizedChime();
    setSoundBlocked(!fallbackPlayed);
    return fallbackPlayed;
  }, []);

  const surfaceNewOrders = useCallback(
    (orderIds: readonly string[]) => {
      const unseenOrderIds = findUnseenOrderIds(
        orderIds,
        seenOrderIdsRef.current
      );

      if (unseenOrderIds.length === 0) {
        return 0;
      }

      rememberOrderIds(seenOrderIdsRef.current, unseenOrderIds);
      for (const orderId of unseenOrderIds) {
        pendingOrderIdsRef.current.add(orderId);
      }

      setHighlightedOrderIds((current) => {
        const next = new Set(current);
        unseenOrderIds.forEach((orderId) => next.add(orderId));
        return next;
      });
      showToast(
        unseenOrderIds.length === 1
          ? "New order received"
          : `${unseenOrderIds.length} new orders received`
      );
      // The punch screen shows no order list, so re-rendering it (and
      // re-sending the whole menu) for someone else's order only interrupts
      // the ticket being built. The badge, toast and sound still fire.
      if (!compact) {
        router.refresh();
      }

      for (const orderId of unseenOrderIds) {
        const existingTimer = highlightTimersRef.current.get(orderId);
        if (existingTimer) {
          window.clearTimeout(existingTimer);
        }

        const timer = window.setTimeout(() => {
          setHighlightedOrderIds((current) => {
            const next = new Set(current);
            next.delete(orderId);
            return next;
          });
          highlightTimersRef.current.delete(orderId);
        }, highlightDurationMs);
        highlightTimersRef.current.set(orderId, timer);
      }

      if (soundEnabledRef.current) {
        const claimedOrderId = unseenOrderIds.find((orderId) =>
          claimCrossTabSound(restaurantId, orderId)
        );
        if (claimedOrderId) {
          void playAlertSound();
        }
      }

      return unseenOrderIds.length;
    },
    [compact, playAlertSound, restaurantId, router, showToast]
  );

  const refreshAlertState = useCallback(() => {
    // Focus, visibility, fallback polling, and repeat alerts can fire together.
    // Share one in-flight server action so those events never multiply reads.
    if (alertRefreshPromiseRef.current) {
      return alertRefreshPromiseRef.current;
    }

    const refreshPromise = fetchNewOrderAlertState()
      .then((state) => {
        const arrivals = state.waitingArrivals ?? [];
        const newcomers = arrivals.filter(
          (arrival) => !knownArrivalIdsRef.current.has(arrival.id)
        );
        knownArrivalIdsRef.current = new Set(arrivals.map((arrival) => arrival.id));
        setWaitingArrivals(arrivals);

        if (newcomers.length > 0) {
          const first = newcomers[0];
          showToast(
            `Customer outside: ${first.car_plate_number || "car pickup"}${
              first.customer_arrival_note ? ` · ${first.customer_arrival_note}` : ""
            }`
          );

          if (
            soundEnabledRef.current &&
            claimCrossTabSound(restaurantId, `arrival-${first.id}`)
          ) {
            void playAlertSound();
          }
        }

        const payments = state.recentOnlinePayments ?? [];
        const newlyPaid = payments.filter(
          (payment) => !knownOnlinePaymentIdsRef.current.has(payment.id)
        );
        newlyPaid.forEach((payment) => knownOnlinePaymentIdsRef.current.add(payment.id));

        if (newlyPaid.length > 0) {
          showToast(
            newlyPaid.length === 1
              ? `Paid online: order #${newlyPaid[0].id.slice(-8).toUpperCase()} — OK to prepare`
              : `${newlyPaid.length} orders paid online — OK to prepare`
          );

          if (
            soundEnabledRef.current &&
            claimCrossTabSound(restaurantId, `paid-${newlyPaid[0].id}`)
          ) {
            void playAlertSound();
          }

          if (!compact) {
            router.refresh();
          }
        }

        const surfacedOrderCount = surfaceNewOrders(state.pendingOrderIds);
        pendingOrderIdsRef.current = new Set(state.pendingOrderIds);
        setNewOrderCount(state.newOrderCount);
        setLastSyncedAt(new Date());
        return { state, surfacedOrderCount };
      })
      .finally(() => {
        if (alertRefreshPromiseRef.current === refreshPromise) {
          alertRefreshPromiseRef.current = null;
        }
      });

    alertRefreshPromiseRef.current = refreshPromise;
    return refreshPromise;
  }, [compact, playAlertSound, restaurantId, router, showToast, surfaceNewOrders]);

  // The realtime handler calls the latest refresh without resubscribing.
  const refreshAlertStateRef = useRef(refreshAlertState);
  useEffect(() => {
    refreshAlertStateRef.current = refreshAlertState;
  }, [refreshAlertState]);

  useEffect(() => {
    setNow(new Date());
    const clock = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(clock);
  }, []);

  const refreshRealtimeAccess = useCallback(() => {
    // Focus and visibilitychange fire together when staff return to the tab.
    // Share one in-flight call so the action queue is not filled ahead of
    // whatever they tap next.
    if (realtimeAccessRefreshRef.current) {
      return realtimeAccessRefreshRef.current;
    }

    const refreshPromise = (async () => {
      try {
        const access = await getRealtimeAccessTokenAction();

        if (!access || access.restaurantId !== restaurantId) {
          setConnectionState("offline");
          return;
        }

        activeRealtimeAccessTokenRef.current = access.accessToken;
        setActiveRealtimeAccessToken(access.accessToken);
      } catch {
        setConnectionState("offline");
      }
    })().finally(() => {
      if (realtimeAccessRefreshRef.current === refreshPromise) {
        realtimeAccessRefreshRef.current = null;
      }
    });

    realtimeAccessRefreshRef.current = refreshPromise;
    return refreshPromise;
  }, [restaurantId]);

  useEffect(() => {
    const initialRefreshTimer = window.setTimeout(() => {
      void refreshAlertState().catch(() => {
        // A stale/expired login should not crash the dashboard alert UI.
      });
    }, 0);

    // Hidden tabs skip reconciliation entirely; the wake handler below
    // catches up as soon as the tab becomes visible again.
    const interval = window.setInterval(() => {
      if (document.visibilityState === "hidden") {
        return;
      }
      void refreshAlertState().catch(() => {
        // A stale/expired login should not crash the dashboard alert UI.
      });
    }, connectionState === "live" ? reconcileIntervalLiveMs : reconcileIntervalFallbackMs);

    const handleWake = () => {
      if (document.visibilityState === "hidden") {
        return;
      }
      void refreshAlertState().catch(() => {
        // A stale/expired login should not crash the dashboard alert UI.
      });
      // A live channel with a fresh token needs nothing; the 30-minute
      // interval below still re-validates access on its own schedule.
      if (
        connectionState !== "live" ||
        realtimeTokenNeedsRefresh(activeRealtimeAccessTokenRef.current)
      ) {
        void refreshRealtimeAccess();
      }
    };
    window.addEventListener("focus", handleWake);
    document.addEventListener("visibilitychange", handleWake);

    return () => {
      window.clearTimeout(initialRefreshTimer);
      window.clearInterval(interval);
      window.removeEventListener("focus", handleWake);
      document.removeEventListener("visibilitychange", handleWake);
    };
  }, [connectionState, refreshAlertState, refreshRealtimeAccess]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      void refreshRealtimeAccess();
    }, realtimeTokenRefreshIntervalMs);

    return () => {
      window.clearInterval(interval);
    };
  }, [refreshRealtimeAccess]);

  useEffect(() => {
    if (!restaurantId || !activeRealtimeAccessToken || !supabase) {
      return;
    }

    let active = true;
    let channel: RealtimeChannel | null = null;

    const subscribe = async () => {
      try {
        setConnectionState("connecting");
        await supabase.realtime.setAuth(activeRealtimeAccessToken);

        if (!active) {
          return;
        }

        // Private, per-restaurant Broadcast channel fed by a database trigger
        // (see src/lib/realtime-topics.ts). Joining is authorized once by
        // the realtime.messages policy, so the topic itself is tenant-scoped.
        channel = supabase
          .channel(restaurantOrdersTopic(restaurantId), privateChannelConfig)
          .on("broadcast", { event: "order_created" }, ({ payload }) => {
            const order = parseOrderBroadcast(payload);

            if (
              !order ||
              // Only alert for genuinely new customer orders. Staff-entered
              // tickets are created already accepted (Preparing), so they
              // should not ring the new-order alert.
              order.status !== "New" ||
              seenOrderIdsRef.current.has(order.id)
            ) {
              return;
            }

            setNewOrderCount((count) => count + 1);
            surfaceNewOrders([order.id]);
          })
          .on("broadcast", { event: "order_updated" }, ({ payload }) => {
            const order = parseOrderBroadcast(payload);

            if (!order) {
              return;
            }

            // A car-pickup customer just tapped "I've arrived": reconcile
            // now instead of waiting for the next slow poll.
            const arrived =
              order.fulfilment_type === "car_pickup" &&
              Boolean(order.customer_arrived_at) &&
              !knownArrivalIdsRef.current.has(order.id);
            // Stripe confirmed a "Pay online" order: tell staff now.
            const paidOnline =
              order.online_payment_status === "paid" &&
              !knownOnlinePaymentIdsRef.current.has(order.id);

            if (arrived || paidOnline) {
              void refreshAlertStateRef.current().catch(() => {
                // The next poll retries.
              });
            }
          })
          .subscribe((status) => {
            if (!active) {
              return;
            }

            setConnectionState(
              status === "SUBSCRIBED"
                ? "live"
                : status === "CLOSED" ||
                    status === "CHANNEL_ERROR" ||
                    status === "TIMED_OUT"
                  ? "offline"
                  : "connecting"
            );
          });
      } catch {
        if (active) {
          setConnectionState("offline");
        }
      }
    };

    void subscribe();

    return () => {
      active = false;

      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [
    activeRealtimeAccessToken,
    restaurantId,
    surfaceNewOrders,
    supabase
  ]);

  useEffect(() => {
    // Nag-poll only while unacknowledged orders exist; an idle dashboard tab
    // makes no server calls from this loop.
    if (!repeatEnabled || !soundEnabled || newOrderCount === 0) {
      return;
    }

    const interval = window.setInterval(async () => {
      try {
        const { state, surfacedOrderCount } = await refreshAlertState();

        if (state.pendingOrderIds.length > 0 && surfacedOrderCount === 0) {
          await playAlertSound();
        }
      } catch {
        // Repeated alerts stop silently if the authenticated session is no longer available.
      }
    }, repeatIntervalMs);

    return () => {
      window.clearInterval(interval);
    };
  }, [newOrderCount, playAlertSound, refreshAlertState, repeatEnabled, soundEnabled]);

  const enableSound = async () => {
    soundEnabledRef.current = true;
    setSoundEnabled(true);
    setStorageBoolean(soundStorageKey, true);
    const played = await playAlertSound();
    showToast(played ? "Sound alerts enabled" : "Tap the speaker again to allow audio");
  };

  const disableSound = () => {
    soundEnabledRef.current = false;
    setSoundEnabled(false);
    setStorageBoolean(soundStorageKey, false);
    setSoundBlocked(false);
  };

  const changeRepeatSetting = (enabled: boolean) => {
    setRepeatEnabled(enabled);
    setStorageBoolean(repeatStorageKey, enabled);
  };

  const contextValue = useMemo(
    () => ({
      highlightedOrderIds,
      now,
      waitingArrivalsById: new Map(waitingArrivals.map((arrival) => [arrival.id, arrival]))
    }),
    [highlightedOrderIds, now, waitingArrivals]
  );

  return (
    <NewOrderAlertsContext.Provider value={contextValue}>
      <div className={`sticky top-0 z-20 border-b border-stone-200 bg-white/95 px-3 py-2 backdrop-blur print:hidden ${compact ? "" : "sm:px-6 lg:px-8"}`}>
        <div className={`mx-auto flex flex-wrap items-center gap-2 ${compact ? "max-w-none" : "max-w-7xl"}`}>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-black ${
              newOrderCount > 0 ? "bg-leaf text-white" : "bg-mint text-leaf"
            }`}
            title="New orders waiting to be accepted"
          >
            <BellRing size={16} />
            <span className="sr-only sm:not-sr-only">New orders:</span>
            {newOrderCount}
          </span>
          <button
            aria-label={soundEnabled && !soundBlocked ? "Sound alerts on — turn off" : "Turn on sound alerts"}
            aria-pressed={soundEnabled && !soundBlocked}
            className={`focus-ring inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-black transition ${
              soundEnabled && !soundBlocked
                ? "bg-leaf text-white"
                : soundBlocked
                  ? "border border-amber-300 bg-amber-50 text-amber-800"
                  : "border border-stone-200 bg-white text-stone-600 hover:border-leaf hover:text-leaf"
            }`}
            onClick={soundEnabled && !soundBlocked ? disableSound : enableSound}
            title={soundEnabled && !soundBlocked ? "Sound alerts are on" : "Sound alerts are off"}
            type="button"
          >
            {soundEnabled && !soundBlocked ? <Volume2 size={16} /> : <VolumeX size={16} />}
            <span className="hidden sm:inline">
              {soundEnabled && !soundBlocked ? "Sound on" : "Sound off"}
            </span>
          </button>
          {/* Only meaningful once sound is on, so it stays out of the way until then. */}
          {soundEnabled && !soundBlocked ? (
            <label
              className={`${compact ? "hidden xl:inline-flex" : "inline-flex"} cursor-pointer items-center gap-1.5 rounded-full border border-stone-200 px-3 py-1.5 text-xs font-bold text-stone-600`}
              title="Keep ringing until every new order is accepted"
            >
              <input
                checked={repeatEnabled}
                className="accent-leaf"
                onChange={(event) => changeRepeatSetting(event.target.checked)}
                type="checkbox"
              />
              <span className="sm:hidden">Repeat</span>
              <span className="hidden sm:inline">Repeat until accepted</span>
            </label>
          ) : null}
          <span
            className={`ml-auto inline-flex items-center gap-1.5 text-xs font-bold ${
              connectionState === "live" ? "text-leaf" : "text-stone-500"
            }`}
            title={`Order alerts are ${connectionState}${
              lastSyncedAt ? ` · last checked ${lastSyncedAt.toLocaleTimeString()}` : ""
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                connectionState === "live"
                  ? "bg-leaf"
                  : connectionState === "offline"
                    ? "bg-amber-500"
                    : "bg-stone-400"
              }`}
            />
            {connectionState === "live" ? "Live" : connectionState === "offline" ? "Offline" : "Connecting"}
          </span>
          <span
            className={`${compact ? "hidden 2xl:inline" : "hidden lg:inline"} text-xs font-semibold text-stone-500`}
            title="The dashboard periodically checks Supabase for orders missed by Realtime."
          >
            {lastSyncedAt
              ? `Checked ${lastSyncedAt.toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit"
                })}`
              : "Checking orders…"}
          </span>
          {waitingArrivals.length > 0 ? (
            <div className="flex w-full flex-wrap items-center gap-2" role="status">
              <span className="inline-flex items-center gap-2 rounded-full bg-violet-700 px-3 py-2 text-sm font-black text-white">
                <CarFront size={16} />
                Waiting outside: {waitingArrivals.length}
              </span>
              {(compact ? waitingArrivals.slice(0, 2) : waitingArrivals).map((arrival) => (
                <a
                  className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-black text-violet-900 hover:border-violet-400"
                  href={arrivalOrderHref(arrival.id)}
                  key={arrival.id}
                >
                  {arrival.car_plate_number || "Car pickup"}
                  {arrival.customer_arrival_note ? (
                    <span className="font-semibold text-violet-800/80">· {arrival.customer_arrival_note}</span>
                  ) : null}
                  {now ? (
                    <span className="font-semibold text-violet-800/70">
                      · {waitingLabel(arrival.customer_arrived_at, now)}
                    </span>
                  ) : null}
                </a>
              ))}
            </div>
          ) : null}
          {connectionState === "offline" ? (
            <p className="w-full text-xs font-bold text-amber-700">
              Live updates offline — still checking for orders every 15 seconds.
            </p>
          ) : null}
          {soundBlocked ? (
            <p className="w-full text-xs font-bold text-amber-700">
              Your browser blocked audio. Tap the speaker button to allow it.
            </p>
          ) : null}
        </div>
      </div>

      {children}

      {toast ? (
        <div
          aria-live="assertive"
          className="fixed right-4 top-20 z-50 flex max-w-sm items-center gap-3 rounded-xl bg-ink px-4 py-3 text-sm font-black text-white shadow-xl print:hidden"
          role="status"
        >
          <Bell className="text-mint" size={20} />
          {toast.message}
        </div>
      ) : null}
    </NewOrderAlertsContext.Provider>
  );
}

export function NewOrderAlertCard({
  children,
  focus = false,
  orderId,
  urgent = false
}: {
  children: React.ReactNode;
  focus?: boolean;
  orderId: string;
  urgent?: boolean;
}) {
  const { highlightedOrderIds } = useContext(NewOrderAlertsContext);
  const realtimeHighlighted = highlightedOrderIds.has(orderId);
  const highlighted = focus || realtimeHighlighted;

  return (
    <article
      className={`overflow-hidden rounded-xl border border-l-4 bg-white shadow-sm transition-all duration-500 ${
        highlighted
          ? `${realtimeHighlighted ? "animate-pulse " : ""}border-leaf ring-4 ring-mint`
          : urgent
            ? "border-rose-200 border-l-rose-500"
            : "border-stone-200 border-l-stone-300"
      }`}
      data-new-order-highlight={highlighted ? "true" : undefined}
      id={`order-${orderId}`}
    >
      {children}
    </article>
  );
}

/**
 * Shown inside a car-pickup order card while that customer is waiting
 * outside. Reads the dashboard's live arrival state, so it appears without a
 * page refresh.
 */
export function CarArrivalBadge({ orderId }: { orderId: string }) {
  const { now, waitingArrivalsById } = useContext(NewOrderAlertsContext);
  const arrival = waitingArrivalsById.get(orderId);

  if (!arrival) {
    return null;
  }

  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-violet-700 px-3 py-2 text-sm font-black text-white">
      <CarFront size={16} />
      Customer is outside
      {now ? (
        <span className="font-semibold text-white/80">
          · waiting {waitingLabel(arrival.customer_arrived_at, now)}
        </span>
      ) : null}
      {arrival.customer_arrival_note ? (
        <span className="w-full font-semibold text-white/90">Parked: {arrival.customer_arrival_note}</span>
      ) : null}
    </p>
  );
}

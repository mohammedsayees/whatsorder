// The live "new orders" count, shared between the header alert (which polls
// and listens to realtime) and dashboard widgets that would otherwise show a
// server-rendered count that goes stale, e.g. after navigating back.
// Client-side module state: one value per browser tab.

let current: number | null = null;
const listeners = new Set<() => void>();

export function publishNewOrderCount(count: number): void {
  if (current === count) {
    return;
  }
  current = count;
  listeners.forEach((listener) => listener());
}

export function subscribeNewOrderCount(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Latest live count, or null before the header alert has reported one. */
export function getLiveNewOrderCount(): number | null {
  return current;
}

export function getServerNewOrderCount(): number | null {
  return null;
}

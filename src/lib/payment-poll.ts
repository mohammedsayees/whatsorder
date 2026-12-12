// Refresh the receipt once when settled or after two minutes for a final Stripe
// reconciliation. A background tab waits for visibility before doing any work.
export function pollPayment(url: string, refresh: () => void) {
  const end = Date.now() + 120_000;
  let delay = 3000;
  let timer: number;
  let active = true;
  let request: AbortController | undefined;

  function schedule() {
    timer = window.setTimeout(check, Math.min(delay, end - Date.now()));
    delay = Math.min(delay * 2, 15_000);
  }

  async function check() {
    if (document.visibilityState !== "visible") {
      document.addEventListener("visibilitychange", check, { once: true });
      return;
    }
    if (Date.now() >= end) {
      refresh();
      return;
    }

    const controller = new AbortController();
    request = controller;
    const timeout = window.setTimeout(() => controller.abort(), Math.min(8000, end - Date.now()));
    let settled = false;
    try {
      settled = (await fetch(url, { signal: controller.signal, cache: "no-store" })).status === 200;
    } catch {
      // Offline or transient. Retry with backoff.
    } finally {
      window.clearTimeout(timeout);
    }
    if (!active) return;
    if (settled) refresh();
    else schedule();
  }

  schedule();
  return () => {
    active = false;
    request?.abort();
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", check);
  };
}

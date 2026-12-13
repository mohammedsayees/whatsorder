/** Quick retries (1 s doubling to 10 s) before we tell the dashboard. */
export const FAST_RECONNECT_ATTEMPTS = 6;
/** After the quick retries, keep trying at this pace until it comes back. */
export const SLOW_RECONNECT_DELAY_MS = 5 * 60 * 1000;

// Only these mean the linked device itself is gone, so the stored credentials
// are useless. 500 ("badSession") is deliberately NOT here: Baileys reports
// every stream:error without an explicit code as 500 (for example the
// `<ack class="status" type="media">` errors WhatsApp sends while delivering
// Status updates), and wiping credentials on those forced a QR rescan.
const REMOVE_AUTH_CODES = new Set([401, 411]);
// Retrying these cannot help: logged out (401), account forbidden (403),
// multi-device mismatch (411), or another connection took over (440).
const STOP_CODES = new Set([401, 403, 411, 440]);

function stopReason(code) {
  if (code === 401) return "WhatsApp removed this linked device. Generate a new QR code.";
  if (code === 440) {
    return "This WhatsApp session was opened by another connection. Reconnect to take it back.";
  }
  return `Connection closed (${code})`;
}

/**
 * Decide what to do after a WhatsApp socket closes.
 *
 * @param {object} input
 * @param {number} input.code Baileys disconnect status code (0 if unknown).
 * @param {boolean} [input.closing] The owner asked to disconnect.
 * @param {boolean} [input.paired] The session has linked-device credentials
 *   (false while it is still waiting for a QR scan).
 * @param {number} [input.reconnectAttempts] Attempts since the last open.
 */
export function connectionClosePolicy({
  code,
  closing = false,
  paired = true,
  reconnectAttempts = 0
}) {
  if (closing) {
    return {
      reconnect: false,
      removeAuth: true,
      reason: "Disconnected by user"
    };
  }

  // Nobody scanned the QR in time. Retrying would just keep showing new QR
  // codes on an unattended screen; the owner can generate a fresh one.
  if (!paired && code === 408) {
    return {
      reconnect: false,
      removeAuth: false,
      reason: "The QR code expired before it was scanned. Generate a new QR code."
    };
  }

  if (STOP_CODES.has(code)) {
    return {
      reconnect: false,
      removeAuth: REMOVE_AUTH_CODES.has(code),
      reason: stopReason(code)
    };
  }

  const nextAttempt = reconnectAttempts + 1;
  if (nextAttempt > FAST_RECONNECT_ATTEMPTS) {
    return {
      reconnect: true,
      removeAuth: false,
      nextAttempt,
      delayMs: SLOW_RECONNECT_DELAY_MS,
      // Tell the dashboard once, when quick retries run out; a later
      // successful reconnect reports "connected" again.
      ...(nextAttempt === FAST_RECONNECT_ATTEMPTS + 1
        ? {
            notify: true,
            reason: "WhatsApp connection lost. Retrying automatically every 5 minutes."
          }
        : {})
    };
  }

  return {
    reconnect: true,
    removeAuth: false,
    nextAttempt,
    // 515 is the expected post-pair socket restart, so resume almost immediately.
    delayMs:
      code === 515
        ? 250
        : Math.min(10_000, 1_000 * 2 ** Math.max(0, nextAttempt - 1))
  };
}

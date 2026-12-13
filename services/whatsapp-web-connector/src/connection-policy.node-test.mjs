import assert from "node:assert/strict";
import test from "node:test";
import {
  FAST_RECONNECT_ATTEMPTS,
  SLOW_RECONNECT_DELAY_MS,
  connectionClosePolicy
} from "./connection-policy.mjs";

test("515 restarts the socket without surfacing a disconnection", () => {
  assert.deepEqual(connectionClosePolicy({ code: 515 }), {
    reconnect: true,
    removeAuth: false,
    nextAttempt: 1,
    delayMs: 250
  });
});

test("transient disconnects retry with bounded backoff", () => {
  assert.deepEqual(
    connectionClosePolicy({ code: 408, reconnectAttempts: 2 }),
    {
      reconnect: true,
      removeAuth: false,
      nextAttempt: 3,
      delayMs: 4_000
    }
  );
});

test("stream errors reported as 500 keep credentials and reconnect", () => {
  // Baileys maps unknown stream:error reasons (e.g. a Status media ack) to 500.
  assert.deepEqual(connectionClosePolicy({ code: 500 }), {
    reconnect: true,
    removeAuth: false,
    nextAttempt: 1,
    delayMs: 1_000
  });
});

test("logout removes stale credentials and asks for a new QR", () => {
  assert.deepEqual(connectionClosePolicy({ code: 401 }), {
    reconnect: false,
    removeAuth: true,
    reason: "WhatsApp removed this linked device. Generate a new QR code."
  });
});

test("a replaced connection stops without deleting credentials", () => {
  const policy = connectionClosePolicy({ code: 440 });
  assert.equal(policy.reconnect, false);
  assert.equal(policy.removeAuth, false);
});

test("manual disconnect does not reconnect", () => {
  assert.deepEqual(
    connectionClosePolicy({ code: 401, closing: true }),
    {
      reconnect: false,
      removeAuth: true,
      reason: "Disconnected by user"
    }
  );
});

test("an unscanned QR that expires stops instead of looping", () => {
  assert.deepEqual(connectionClosePolicy({ code: 408, paired: false }), {
    reconnect: false,
    removeAuth: false,
    reason: "The QR code expired before it was scanned. Generate a new QR code."
  });
});

test("a paired session timing out keeps retrying", () => {
  assert.equal(connectionClosePolicy({ code: 408, paired: true }).reconnect, true);
});

test("after quick retries it notifies once, then keeps retrying slowly", () => {
  assert.deepEqual(
    connectionClosePolicy({
      code: 428,
      reconnectAttempts: FAST_RECONNECT_ATTEMPTS
    }),
    {
      reconnect: true,
      removeAuth: false,
      nextAttempt: FAST_RECONNECT_ATTEMPTS + 1,
      delayMs: SLOW_RECONNECT_DELAY_MS,
      notify: true,
      reason: "WhatsApp connection lost. Retrying automatically every 5 minutes."
    }
  );
  assert.deepEqual(
    connectionClosePolicy({
      code: 428,
      reconnectAttempts: FAST_RECONNECT_ATTEMPTS + 5
    }),
    {
      reconnect: true,
      removeAuth: false,
      nextAttempt: FAST_RECONNECT_ATTEMPTS + 6,
      delayMs: SLOW_RECONNECT_DELAY_MS
    }
  );
});

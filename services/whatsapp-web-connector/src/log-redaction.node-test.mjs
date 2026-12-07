import assert from "node:assert/strict";
import test from "node:test";
import { installConsoleRedaction, redactConsoleArgs } from "./log-redaction.mjs";

test("drops libsignal session records but keeps the message", () => {
  const record = { currentRatchet: { ephemeralKeyPair: { privKey: Buffer.from([1, 2, 3]) } } };
  assert.deepEqual(redactConsoleArgs(["Closing session:", record]), ["Closing session"]);
  assert.deepEqual(redactConsoleArgs(["Opening session:", record]), ["Opening session"]);
  assert.deepEqual(redactConsoleArgs(["Session already closed", record]), ["Session already closed"]);
});

test("leaves other logs alone", () => {
  assert.deepEqual(redactConsoleArgs(["restoring WhatsApp socket"]), ["restoring WhatsApp socket"]);
  assert.deepEqual(redactConsoleArgs(["count", 3]), ["count", 3]);
});

test("patches console methods", () => {
  const seen = [];
  const fake = { log: (...a) => seen.push(a), info: (...a) => seen.push(a), warn: (...a) => seen.push(a), error: (...a) => seen.push(a), debug: (...a) => seen.push(a) };
  installConsoleRedaction(fake);
  fake.info("Closing session:", { privKey: "secret" });
  assert.deepEqual(seen, [["Closing session"]]);
});

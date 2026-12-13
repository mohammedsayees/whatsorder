import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import {
  chmod,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile
} from "node:fs/promises";
import path from "node:path";
import makeWASocket, {
  Browsers,
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState as loadMultiFileAuthState
} from "@whiskeysockets/baileys";
import pino from "pino";
import { installConsoleRedaction } from "./log-redaction.mjs";
import { connectionClosePolicy } from "./connection-policy.mjs";
import { classifyStatus, createOutbox } from "./outbox.mjs";
import { groupList, recipientJid } from "./recipients.mjs";

const port = Number(process.env.CONNECTOR_PORT ?? process.env.PORT ?? 8080);
const appUrl = process.env.WHATSORDER_APP_URL?.replace(/\/$/, "");
const sharedSecret = process.env.WHATSORDER_CONNECTOR_SECRET;
const dataDir = path.resolve(process.env.CONNECTOR_DATA_DIR ?? "/data/sessions");
const maxBodyBytes = 4 * 1024 * 1024;
const maxAudioBytes = 2_500_000;
const signatureToleranceMs = 5 * 60 * 1000;
const sessionIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
installConsoleRedaction();
const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });
const baileysLogger = pino({ level: process.env.BAILEYS_LOG_LEVEL ?? "warn" });
const sessions = new Map();

if (!appUrl || !sharedSecret) {
  throw new Error("WHATSORDER_APP_URL and WHATSORDER_CONNECTOR_SECRET are required");
}

await mkdir(dataDir, { recursive: true, mode: 0o700 });
await chmod(dataDir, 0o700);

function signatureFor(body, timestamp, target = "") {
  return createHmac("sha256", sharedSecret)
    .update(`${timestamp}.${target}.${body}`)
    .digest("hex");
}

function validSignature(body, headers, target) {
  const timestamp = headers["x-whatsorder-timestamp"];
  const signature = headers["x-whatsorder-signature"];
  if (
    typeof timestamp !== "string" ||
    typeof signature !== "string" ||
    !/^\d+$/.test(timestamp) ||
    Math.abs(Date.now() - Number(timestamp)) > signatureToleranceMs
  ) {
    return false;
  }
  const expected = signatureFor(body, timestamp, target);
  const receivedBytes = Buffer.from(signature);
  const expectedBytes = Buffer.from(expected);
  return (
    receivedBytes.length === expectedBytes.length &&
    timingSafeEqual(receivedBytes, expectedBytes)
  );
}

/** One signed POST. "ok", "drop" (app rejected it for good) or "retry". */
async function sendEventOnce(event) {
  const body = JSON.stringify(event);
  const timestamp = String(Date.now());
  try {
    const response = await fetch(`${appUrl}/api/whatsapp-web/events`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-whatsorder-timestamp": timestamp,
        "x-whatsorder-signature": signatureFor(
          body,
          timestamp,
          "POST:/api/whatsapp-web/events"
        )
      },
      body,
      signal: AbortSignal.timeout(20_000)
    });
    if (response.ok) return "ok";
    logger.warn({ status: response.status, type: event.type }, "event callback rejected");
    return classifyStatus(response.status);
  } catch (error) {
    logger.warn({ error: error?.message, type: event.type }, "event callback failed");
    return "retry";
  }
}

// Customer messages must survive app downtime: they go through the on-disk
// outbox (retried with backoff, in order). Connection-state events (qr,
// connected, disconnected) are only meaningful now, so they get a few quick
// attempts and are then superseded by the next state change.
const outbox = createOutbox({
  // Inside the session volume; restoreSessions only reads UUID-named dirs.
  dir: path.join(dataDir, ".outbox"),
  send: sendEventOnce,
  logger
});

async function postEvent(event) {
  if (event.type === "message") {
    await outbox.deliver(event);
    return true;
  }
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const result = await sendEventOnce(event);
    if (result === "ok") return true;
    if (result === "drop") return false;
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
  }
  return false;
}

function sessionDirectory(sessionId) {
  if (!sessionIdPattern.test(sessionId)) throw new Error("Invalid session id");
  return path.join(dataDir, sessionId);
}

async function writeMetadata(sessionId, restaurantId) {
  const directory = sessionDirectory(sessionId);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(
    path.join(directory, "whatsorder-session.json"),
    JSON.stringify({ sessionId, restaurantId }),
    { mode: 0o600 }
  );
}

function disconnectCode(lastDisconnect) {
  return Number(lastDisconnect?.error?.output?.statusCode ?? 0);
}

function messageText(message) {
  return (
    message.message?.conversation ??
    message.message?.extendedTextMessage?.text ??
    ""
  ).trim();
}

function messageTimestamp(message) {
  const value = message.messageTimestamp;
  return typeof value === "number" ? String(value) : value?.toString?.() ?? undefined;
}

function phoneJid(message) {
  return [message.key?.remoteJidAlt, message.key?.remoteJid].find((jid) =>
    jid?.endsWith("@s.whatsapp.net")
  );
}

async function handleIncoming(session, envelope) {
  if (!envelope.key?.id || envelope.key.fromMe) return;
  const jid = phoneJid(envelope);
  if (!jid) return;
  const from = jid.split("@")[0]?.replace(/\D/g, "");
  if (!from) return;

  const text = messageText(envelope);
  const audioMessage = envelope.message?.audioMessage;
  if (!text && !audioMessage) return;

  const event = {
    type: "message",
    restaurantId: session.restaurantId,
    sessionId: session.sessionId,
    message: {
      id: envelope.key.id,
      from,
      profileName: envelope.pushName?.slice(0, 120),
      type: audioMessage ? "audio" : "text",
      body: text,
      timestamp: messageTimestamp(envelope)
    }
  };

  if (audioMessage) {
    try {
      const bytes = await downloadMediaMessage(
        envelope,
        "buffer",
        {},
        {
          logger: baileysLogger,
          reuploadRequest: session.socket.updateMediaMessage
        }
      );
      if (bytes.length <= maxAudioBytes) {
        event.message.audioBase64 = bytes.toString("base64");
        event.message.audioMime = audioMessage.mimetype ?? "audio/ogg";
      } else {
        event.message.body = "[voice message too large to transcribe]";
      }
    } catch (error) {
      logger.warn({ error: error?.message, sessionId: session.sessionId }, "audio download failed");
      event.message.body = "[voice message unavailable]";
    }
  }

  await postEvent(event);
}

async function startSession(sessionId, restaurantId, reconnectAttempts = 0) {
  const existing = sessions.get(sessionId);
  if (existing) {
    if (existing.restaurantId !== restaurantId) throw new Error("Session tenant mismatch");
    return existing;
  }

  await writeMetadata(sessionId, restaurantId);
  const directory = sessionDirectory(sessionId);
  const { state, saveCreds } = await loadMultiFileAuthState(directory);
  const { version } = await fetchLatestBaileysVersion();
  const session = {
    sessionId,
    restaurantId,
    socket: null,
    closing: false,
    reconnectAttempts
  };
  const socket = makeWASocket({
    version,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, baileysLogger)
    },
    browser: Browsers.ubuntu("WhatsOrder"),
    logger: baileysLogger,
    printQRInTerminal: false,
    markOnlineOnConnect: false,
    syncFullHistory: false
  });
  session.socket = socket;
  sessions.set(sessionId, session);

  socket.ev.process(async (events) => {
    // Pairing credentials and the 515 restart can arrive in the same event batch.
    // Persist the credentials before creating the replacement socket.
    if (events["creds.update"]) {
      await saveCreds();
    }

    const messageUpdate = events["messages.upsert"];
    if (messageUpdate?.type === "notify") {
      for (const message of messageUpdate.messages.slice(0, 20)) {
        await handleIncoming(session, message);
      }
    }

    const connectionUpdate = events["connection.update"];
    if (!connectionUpdate) return;
    const { connection, lastDisconnect, qr } = connectionUpdate;
    if (qr) {
      await postEvent({ type: "qr", restaurantId, sessionId, qr });
    }
    if (connection === "open") {
      session.reconnectAttempts = 0;
      const phone = socket.user?.id?.split(":")[0]?.replace(/\D/g, "");
      await postEvent({
        type: "connected",
        restaurantId,
        sessionId,
        phone,
        displayName: socket.user?.name
      });
    }
    if (connection === "close") {
      // Ignore late close notifications from a socket already replaced by a retry.
      if (sessions.get(sessionId) !== session) return;
      sessions.delete(sessionId);
      const code = disconnectCode(lastDisconnect);
      const policy = connectionClosePolicy({
        code,
        closing: session.closing,
        // Set once a QR scan links the device; absent while waiting for a scan.
        paired: Boolean(state.creds.me),
        reconnectAttempts: session.reconnectAttempts
      });

      if (policy.removeAuth) {
        await rm(sessionDirectory(sessionId), { recursive: true, force: true });
      }

      if (policy.notify) {
        logger.warn({ code: code || "unknown", sessionId }, "WhatsApp quick reconnects exhausted");
        await postEvent({
          type: "disconnected",
          restaurantId,
          sessionId,
          reason: policy.reason
        });
      }

      if (policy.reconnect) {
        logger.info(
          {
            code: code || "unknown",
            delayMs: policy.delayMs,
            reconnectAttempt: policy.nextAttempt,
            sessionId
          },
          code === DisconnectReason.restartRequired
            ? "restarting WhatsApp socket after pairing"
            : "restoring WhatsApp socket"
        );
        setTimeout(() => {
          startSession(
            sessionId,
            restaurantId,
            policy.nextAttempt
          ).catch(async (error) => {
            logger.error(
              { error: error?.message, sessionId },
              "session reconnect failed"
            );
            await postEvent({
              type: "disconnected",
              restaurantId,
              sessionId,
              reason: "Could not restart the WhatsApp connection."
            });
          });
        }, policy.delayMs);
        return;
      }

      logger.warn(
        {
          code: code || "unknown",
          error: lastDisconnect?.error?.message,
          removedAuth: policy.removeAuth,
          sessionId
        },
        "WhatsApp session stopped"
      );
      await postEvent({
        type: "disconnected",
        restaurantId,
        sessionId,
        reason: policy.reason
      });
    }
  });

  return session;
}

async function readBody(request) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > maxBodyBytes) throw new Error("BODY_TOO_LARGE");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function json(response, status, value) {
  const body = JSON.stringify(value);
  response.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(body)
  });
  response.end(body);
}

const server = createServer(async (request, response) => {
  if (request.method === "GET" && request.url === "/health") {
    return json(response, 200, { ok: true, sessions: sessions.size });
  }

  let body;
  try {
    body = await readBody(request);
  } catch (error) {
    return json(response, error.message === "BODY_TOO_LARGE" ? 413 : 400, { ok: false });
  }
  if (!validSignature(body, request.headers, `${request.method}:${request.url}`)) {
    return json(response, 401, { ok: false, error: "Invalid signature" });
  }

  const match = request.url?.match(/^\/sessions\/([^/]+)(\/connect|\/messages|\/groups)?$/);
  if (!match || !sessionIdPattern.test(match[1])) {
    return json(response, 404, { ok: false, error: "Unknown route" });
  }
  const sessionId = match[1];
  let payload;
  try {
    payload = JSON.parse(body || "{}");
  } catch {
    return json(response, 400, { ok: false, error: "Invalid JSON" });
  }

  try {
    if (request.method === "POST" && match[2] === "/connect") {
      if (typeof payload.restaurantId !== "string") throw new Error("Missing restaurant id");
      await startSession(sessionId, payload.restaurantId);
      return json(response, 202, { ok: true, status: "connecting" });
    }

    const session = sessions.get(sessionId);
    if (!session) return json(response, 409, { ok: false, error: "Session is not connected" });

    if (request.method === "POST" && match[2] === "/messages") {
      const to = recipientJid(payload.to);
      const text = String(payload.body ?? "").trim().slice(0, 4096);
      if (!to || !text) throw new Error("Recipient and message are required");
      await session.socket.sendMessage(to, { text });
      return json(response, 200, { ok: true, id: payload.clientMessageId ?? null });
    }

    // Groups the linked number is in, so the owner can pick one for staff alerts.
    if (request.method === "POST" && match[2] === "/groups") {
      if (payload.restaurantId !== session.restaurantId) throw new Error("Session tenant mismatch");
      const groups = groupList(await session.socket.groupFetchAllParticipating());
      return json(response, 200, { ok: true, groups });
    }

    if (request.method === "DELETE" && !match[2]) {
      if (payload.restaurantId !== session.restaurantId) throw new Error("Session tenant mismatch");
      session.closing = true;
      await session.socket.logout().catch(() => session.socket.end(undefined));
      sessions.delete(sessionId);
      await rm(sessionDirectory(sessionId), { recursive: true, force: true });
      return json(response, 200, { ok: true });
    }
  } catch (error) {
    logger.warn({ error: error?.message, sessionId }, "request failed");
    return json(response, 400, { ok: false, error: error?.message ?? "Request failed" });
  }

  return json(response, 404, { ok: false, error: "Unknown route" });
});

async function restoreSessions() {
  const entries = await readdir(dataDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || !sessionIdPattern.test(entry.name)) continue;
    try {
      const metadata = JSON.parse(
        await readFile(path.join(dataDir, entry.name, "whatsorder-session.json"), "utf8")
      );
      if (metadata.sessionId === entry.name && typeof metadata.restaurantId === "string") {
        await startSession(entry.name, metadata.restaurantId);
      }
    } catch (error) {
      logger.warn({ error: error?.message, sessionId: entry.name }, "session restore skipped");
    }
  }
}

/**
 * Every 5 minutes, ask the app to run its time-based staff checks (e.g. "hasn't
 * clocked in") for the restaurants linked here. The app verifies each session
 * against its own records before sending anything. Best effort, never retried.
 */
const staffCheckIntervalMs = 5 * 60 * 1000;
async function pingStaffCheck() {
  const linked = [...sessions.values()]
    .filter((session) => session.socket && !session.closing)
    .map((session) => ({ sessionId: session.sessionId, restaurantId: session.restaurantId }));
  if (linked.length === 0) return;
  const body = JSON.stringify({ sessions: linked });
  const timestamp = String(Date.now());
  try {
    const response = await fetch(`${appUrl}/api/whatsapp-web/staff-check`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-whatsorder-timestamp": timestamp,
        "x-whatsorder-signature": signatureFor(body, timestamp, "POST:/api/whatsapp-web/staff-check")
      },
      body,
      signal: AbortSignal.timeout(50_000)
    });
    if (!response.ok) logger.warn({ status: response.status }, "staff check rejected");
  } catch (error) {
    logger.warn({ error: error?.message }, "staff check failed");
  }
}
const staffCheckTimer = setInterval(() => {
  pingStaffCheck().catch(() => undefined);
}, staffCheckIntervalMs);
staffCheckTimer.unref();

await restoreSessions();
// Deliver anything left from before a restart.
outbox.flush().catch((error) => logger.error({ error: error?.message }, "outbox flush failed"));
server.listen(port, "0.0.0.0", () => {
  logger.info({ port, dataDir }, "WhatsOrder WhatsApp Web connector listening");
});

// A restart or redeploy must keep the linked devices: drop the sessions from
// the map first so their close handlers ignore the shutdown (no auth removal,
// no reconnect, no "disconnected" event). restoreSessions picks them up again.
async function shutdown() {
  server.close();
  const active = [...sessions.values()];
  sessions.clear();
  for (const session of active) {
    session.socket.end(undefined);
  }
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

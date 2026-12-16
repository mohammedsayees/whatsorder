import { after, NextRequest, NextResponse } from "next/server";
import {
  getChatConversationByPhone,
  getChatMessages,
  isAiReplyBudgetExhausted,
  isRecentDuplicateBotReply,
  isChatAutomationActive,
  maskCustomerLinkToken,
  recordBotReply,
  recordInboundChatMessages,
  recordOutboundChatMessage,
  requestChatHandoff
} from "@/lib/chat-inbox";
import {
  generateWhatsAppAiReply,
  getWhatsAppChatbotSettings,
  shouldSendWhatsAppWelcome
} from "@/lib/whatsapp-ai";
import { storeChatMediaBytes } from "@/lib/chat-media";
import { withdrawMarketingConsentByPhone } from "@/lib/marketing/consent";
import {
  isMarketingOptOutKeyword,
  optOutConfirmationMessage
} from "@/lib/marketing/opt-out";
import {
  parseCustomerSignInMessage,
  signInReplyMessage
} from "@/lib/customer-auth/sign-in-keyword";
import { verifyStampClaimCode } from "@/lib/customer-auth/stamp-claim-code";
import { claimOrderStampForPhone } from "@/lib/customer-auth/stamp-claim-server";
import { stampClaimReplyText } from "@/lib/stamp-claim-text";
import { mintLinkToken } from "@/lib/customer-auth/tokens";
import { buildCustomerLinkUrl } from "@/lib/customer-auth/whatsapp-cloud";
import { sendRestaurantWhatsAppText } from "@/lib/whatsapp-integration";
import { handleWhatsAppOrderMessage } from "@/lib/whatsapp-ordering";
import { planAllowsOrFalse } from "@/lib/plan-gates";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  CONNECTOR_SIGNATURE_HEADER,
  CONNECTOR_TIMESTAMP_HEADER,
  verifyConnectorPayload
} from "@/lib/whatsapp-web-signing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type ConnectorEvent = {
  type?: "qr" | "connected" | "disconnected" | "error" | "message";
  restaurantId?: string;
  sessionId?: string;
  qr?: string;
  phone?: string;
  displayName?: string;
  reason?: string;
  message?: {
    id?: string;
    from?: string;
    profileName?: string;
    type?: "text" | "audio";
    body?: string;
    timestamp?: string;
    audioBase64?: string;
    audioMime?: string;
  };
};

async function runReceptionist(input: {
  restaurantId: string;
  phone: string;
  text: string;
  type: "text" | "audio";
  baseUrl: string;
  audioBase64?: string;
  audioMime?: string;
}) {
  // AI replies are a Growth feature (pricing v2); fail closed — no paid AI
  // call when the plan can't be confirmed. Order intake is never gated.
  if (!(await planAllowsOrFalse(input.restaurantId, "chat_inbox"))) return;
  const settings = await getWhatsAppChatbotSettings(input.restaurantId);
  if (
    !settings.enabled ||
    (input.type === "text" && !settings.answer_text) ||
    (input.type === "audio" && !settings.answer_audio)
  ) {
    return;
  }

  const conversation = await getChatConversationByPhone(
    input.restaurantId,
    input.phone
  );
  if (!conversation || !isChatAutomationActive(conversation)) return;
  // Paid AI call: stop auto-replying to a spamming number or a bot loop.
  // The message is already in the inbox for staff.
  if (await isAiReplyBudgetExhausted(input.restaurantId, conversation.id)) return;

  // Last few messages (this one included, so drop it) give the AI context.
  const recent = await getChatMessages(input.restaurantId, conversation.id, 11);
  const history = recent
    .slice(0, -1)
    .map((m) => ({
      from: m.direction === "inbound" ? ("customer" as const) : ("restaurant" as const),
      text:
        m.message_type === "text"
          ? m.body.slice(0, 300)
          : `[${m.message_type}]`
    }));

  const result = await generateWhatsAppAiReply({
    restaurantId: input.restaurantId,
    text: input.text,
    baseUrl: input.baseUrl,
    settings,
    phone: input.phone,
    history,
    isVoiceNote: input.type === "audio",
    allowWelcome: shouldSendWhatsAppWelcome(conversation.last_bot_reply_at),
    ...(input.audioBase64 && input.audioMime
      ? { audio: { base64: input.audioBase64, mimeType: input.audioMime } }
      : {})
  });
  if (!result) return;
  if (
    await isRecentDuplicateBotReply(
      input.restaurantId,
      conversation.id,
      result.reply
    )
  ) {
    return;
  }

  const sent = await sendRestaurantWhatsAppText(
    input.restaurantId,
    input.phone,
    result.reply
  );
  if (!sent) return;

  await recordOutboundChatMessage({
    restaurantId: input.restaurantId,
    conversationId: conversation.id,
    body: result.reply,
    senderType: "ai",
    waMessageId: sent
  });
  if (result.handoff) {
    await requestChatHandoff(
      input.restaurantId,
      conversation.id,
      input.text || "Customer voice message requires staff"
    );
  } else {
    await recordBotReply(input.restaurantId, conversation.id);
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const rawBody = await req.text();
  if (
    !verifyConnectorPayload({
      body: rawBody,
      timestamp: req.headers.get(CONNECTOR_TIMESTAMP_HEADER),
      signature: req.headers.get(CONNECTOR_SIGNATURE_HEADER),
      secret: process.env.WHATSAPP_WEB_CONNECTOR_SECRET,
      target: "POST:/api/whatsapp-web/events"
    })
  ) {
    return new NextResponse("Invalid connector signature", { status: 401 });
  }

  let event: ConnectorEvent;
  try {
    event = JSON.parse(rawBody) as ConnectorEvent;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  if (!event.restaurantId || !event.sessionId || !event.type) {
    return NextResponse.json({ ok: false, error: "Incomplete event" }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  if (!admin) {
    return NextResponse.json({ ok: false, error: "Database unavailable" }, { status: 503 });
  }

  const { data: integration } = await admin
    .from("whatsapp_integrations")
    .select("restaurant_id, connector_session_id, restaurants!inner(staff_only)")
    .eq("restaurant_id", event.restaurantId)
    .eq("connector_session_id", event.sessionId)
    .maybeSingle();
  if (!integration) {
    return new NextResponse("Unknown connector session", { status: 403 });
  }

  const nowIso = new Date().toISOString();
  if (event.type !== "message") {
    const update =
      event.type === "qr"
        ? {
            status: "qr_ready",
            qr_payload: event.qr?.slice(0, 8192) ?? null,
            qr_expires_at: new Date(Date.now() + 60_000).toISOString(),
            last_error: null,
            last_seen_at: nowIso,
            updated_at: nowIso
          }
        : event.type === "connected"
          ? {
              status: "active",
              phone_number: event.phone?.replace(/\D/g, "") || null,
              display_name: event.displayName?.slice(0, 120) || null,
              qr_payload: null,
              qr_expires_at: null,
              connected_at: nowIso,
              last_seen_at: nowIso,
              last_error: null,
              updated_at: nowIso
            }
          : {
              status: event.type === "error" ? "error" : "disconnected",
              qr_payload: null,
              qr_expires_at: null,
              last_error: event.reason?.slice(0, 500) || null,
              last_seen_at: nowIso,
              updated_at: nowIso
            };
    await admin
      .from("whatsapp_integrations")
      .update(update)
      .eq("restaurant_id", event.restaurantId)
      .eq("connector_session_id", event.sessionId);
    return NextResponse.json({ ok: true });
  }

  // Outbound-only Staff connector. Keep contact messages out of the inbox,
  // voice storage, customer sign-in, ordering and AI pipelines.
  const tenant = integration.restaurants;
  if ((Array.isArray(tenant) ? tenant[0] : tenant)?.staff_only) return NextResponse.json({ ok: true });
  const message = event.message;
  const phone = message?.from?.replace(/\D/g, "") ?? "";
  const messageId = message?.id ? `web:${message.id}` : "";
  if (!message || !phone || !messageId || !["text", "audio"].includes(message.type ?? "")) {
    return NextResponse.json({ ok: true });
  }

  // Connector retries are at-least-once. Do not send a second AI response.
  const { data: existing } = await admin
    .from("whatsapp_messages")
    .select("id")
    .eq("restaurant_id", event.restaurantId)
    .eq("wa_message_id", messageId)
    .maybeSingle();

  const type = message.type === "audio" ? "audio" : "text";
  const body = (message.body ?? "").slice(0, 4096);
  await Promise.all([
    existing ? Promise.resolve() : recordInboundChatMessages(event.restaurantId, [
      {
        waMessageId: messageId,
        from: phone,
        type,
        body,
        timestamp: message.timestamp,
        profileName: message.profileName?.slice(0, 120)
      }
    ]),
    admin
      .from("whatsapp_integrations")
      .update({ last_seen_at: nowIso, updated_at: nowIso })
      .eq("restaurant_id", event.restaurantId)
      .eq("connector_session_id", event.sessionId)
  ]);

  const audioBase64 = message.audioBase64?.slice(0, 3_500_000);
  const audioMime = message.audioMime?.slice(0, 100);
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? req.nextUrl.origin;
  // Keep the voice note so staff can play it in the inbox (a voice note is
  // often the order itself). Runs on retries too: the upload is an upsert.
  if (type === "audio" && audioBase64) {
    const restaurantId = event.restaurantId;
    after(() =>
      storeChatMediaBytes(
        restaurantId,
        messageId,
        Buffer.from(audioBase64, "base64"),
        audioMime || "audio/ogg"
      )
    );
  }
  // Persist a pilot command and its reply before acknowledging the connector.
  // Retried inbound IDs may still need processing after a previous failed attempt.
  // Marketing opt-out keyword: withdraw consent for this restaurant only,
  // confirm once, and never hand the message to ordering or the AI.
  if (type === "text" && isMarketingOptOutKeyword(body)) {
    const restaurantId = event.restaurantId;
    const withdrawn = await withdrawMarketingConsentByPhone(
      restaurantId,
      phone,
      "customer_replied_stop"
    );
    if (!withdrawn) {
      return NextResponse.json({ ok: false }, { status: 503 });
    }
    if (!existing) {
      const { data: restaurant } = await admin
        .from("restaurants")
        .select("name")
        .eq("id", restaurantId)
        .maybeSingle();
      const reply = optOutConfirmationMessage(
        (restaurant as { name?: string } | null)?.name ?? ""
      );
      const sent = await sendRestaurantWhatsAppText(restaurantId, phone, reply);
      if (sent) {
        await recordOutboundChatMessage({
          restaurantId,
          phone,
          body: reply,
          waMessageId: sent,
          senderType: "system"
        });
      }
    }
    return NextResponse.json({ ok: true });
  }
  // "Login" (the account page's Sign in with WhatsApp button): reply with a
  // one-time sign-in link for this sender at this café, and nothing else.
  // The sender is the phone WhatsApp delivered from (the connector drops
  // non-phone LIDs), so the link signs them into their own history only.
  const signIn = type === "text" ? parseCustomerSignInMessage(body) : null;
  if (signIn) {
    if (existing) {
      return NextResponse.json({ ok: true });
    }
    const restaurantId = event.restaurantId;
    const { data: restaurant } = await admin
      .from("restaurants")
      .select("name, slug")
      .eq("id", restaurantId)
      .maybeSingle();
    const cafe = restaurant as { name?: string; slug?: string } | null;
    if (!cafe?.slug) {
      return NextResponse.json({ ok: true });
    }
    try {
      // "Login #<code>" from a receipt: add the stamp now, for the phone
      // WhatsApp delivered from, so it never depends on which browser later
      // opens the sign-in link.
      const stampOrderId = signIn.stampCode ? verifyStampClaimCode(signIn.stampCode, restaurantId) : null;
      const stampLine = stampOrderId
        ? stampClaimReplyText(await claimOrderStampForPhone({ restaurantId, orderId: stampOrderId, phone }))
        : null;
      const token = await mintLinkToken({ restaurantId, phone });
      const signInReply = signInReplyMessage(
        cafe.name ?? "",
        buildCustomerLinkUrl(baseUrl, token, cafe.slug, "account")
      );
      const reply = stampLine ? `${stampLine}\n\n${signInReply}` : signInReply;
      const sent = await sendRestaurantWhatsAppText(restaurantId, phone, reply);
      if (sent) {
        await recordOutboundChatMessage({
          restaurantId,
          phone,
          // Stored copy is redacted: staff reading the thread must not get
          // a usable customer-login link.
          body: maskCustomerLinkToken(reply),
          waMessageId: sent,
          senderType: "system"
        });
      }
    } catch {
      console.error("WhatsOrder sign-in link could not be sent");
    }
    return NextResponse.json({ ok: true });
  }
  if (type === "text") {
    try {
      // Order-intent messages go to chat ordering before the receptionist's
      // menu-link reply; anything else (questions, greetings) falls through.
      if (await handleWhatsAppOrderMessage({ restaurantId: event.restaurantId, phone,
        messageId, text: body, baseUrl, sentAt: message.timestamp })) return NextResponse.json({ ok: true });
    } catch {
      console.error("WhatsOrder chat ordering retry required");
      return NextResponse.json({ ok: false }, { status: 503 });
    }
  }
  if (existing) return NextResponse.json({ ok: true });
  after(() =>
    runReceptionist({
      restaurantId: event.restaurantId as string,
      phone,
      text: body,
      type,
      baseUrl,
      audioBase64,
      audioMime
    })
  );

  return NextResponse.json({ ok: true });
}

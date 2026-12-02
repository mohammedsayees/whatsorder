import { ArrowLeft, ChevronDown, MessageCircle, Search, UserRound } from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";
import {
  assignChatConversationAction,
  setChatAutomationAction,
  setChatStatusAction
} from "@/app/admin/chats/actions";
import { ChatComposer } from "@/components/admin/chats/ChatComposer";
import { ChatRefreshButton } from "@/components/admin/chats/ChatRefreshButton";
import { ChatsLive } from "@/components/admin/chats/ChatsLive";
import { ChatThreadScroller } from "@/components/admin/chats/ChatThreadScroller";
import { WhatsAppSectionNav } from "@/components/admin/WhatsAppSectionNav";
import { accessTokenCookieName } from "@/lib/auth-cookies";
import {
  getChatConversation,
  getChatConversations,
  getChatCustomerSnapshot,
  getChatAssignees,
  getChatMetrics,
  getChatMessages,
  isChatAutomationActive,
  isChatConversationFilter,
  serviceWindowRemainingMs,
  type ChatConversation,
  type ChatConversationFilter,
  type ChatMessage
} from "@/lib/chat-inbox";
import { getChatMediaSignedUrl } from "@/lib/chat-media";
import { formatCurrency } from "@/lib/currency";
import {
  formatRestaurantDate,
  formatRestaurantDateTime,
  formatRestaurantTime,
  getRestaurantDateKey
} from "@/lib/date-time";
import { requirePlanFeature } from "@/lib/plan-gates";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getWhatsAppIntegration } from "@/lib/whatsapp-integration";

export const dynamic = "force-dynamic";

const FILTER_TABS: Array<{ value: ChatConversationFilter | "all"; label: string }> = [
  { value: "open", label: "Open" },
  { value: "unread", label: "Unread" },
  { value: "handoff", label: "Needs staff" },
  { value: "closed", label: "Closed" },
  { value: "all", label: "All" }
];

function conversationLabel(conversation: ChatConversation) {
  return conversation.customer_name?.trim() || `+${conversation.customer_phone}`;
}

function windowBadge(lastInboundAt: string | null) {
  const remainingMs = serviceWindowRemainingMs(lastInboundAt);
  if (remainingMs <= 0) {
    return {
      label: "Reply window closed",
      className: "bg-stone-100 text-stone-500"
    };
  }
  const hours = Math.floor(remainingMs / (60 * 60 * 1000));
  const minutes = Math.floor((remainingMs % (60 * 60 * 1000)) / (60 * 1000));
  return {
    label:
      hours > 0
        ? `Reply window: ${hours}h ${minutes}m left`
        : `Reply window: ${minutes}m left`,
    className: "bg-mint/20 text-leaf"
  };
}

function ChatMessageContent({
  message,
  mediaUrl
}: {
  message: ChatMessage;
  mediaUrl?: string;
}) {
  if (message.message_type === "text") {
    return (
      <p className="whitespace-pre-wrap text-sm font-medium [overflow-wrap:anywhere]">
        {message.body}
      </p>
    );
  }

  const caption = message.body ? (
    <p className="mt-1 whitespace-pre-wrap text-sm font-medium [overflow-wrap:anywhere]">
      {message.body}
    </p>
  ) : null;

  if (!mediaUrl) {
    return (
      <div>
        <p className="text-sm font-semibold italic text-stone-500">
          [{message.message_type}]
          {message.media_path ? "" : " — media unavailable"}
        </p>
        {caption}
      </div>
    );
  }

  const mime = message.media_mime ?? "";
  if (mime.startsWith("image/")) {
    return (
      <div>
        {/* Signed URLs expire hourly, so next/image optimization caching is
            counterproductive here. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          alt={message.body || "Image from customer"}
          className="max-h-64 max-w-full rounded-xl"
          src={mediaUrl}
        />
        {caption}
      </div>
    );
  }
  if (mime.startsWith("audio/")) {
    return (
      <div>
        <audio className="max-w-full" controls preload="none" src={mediaUrl} />
        {caption}
      </div>
    );
  }
  if (mime.startsWith("video/")) {
    return (
      <div>
        <video className="max-h-64 max-w-full rounded-xl" controls preload="none" src={mediaUrl} />
        {caption}
      </div>
    );
  }
  return (
    <div>
      <a
        className="focus-ring text-sm font-black text-leaf underline underline-offset-2"
        href={mediaUrl}
        rel="noreferrer"
        target="_blank"
      >
        Download {message.message_type}
        {message.body ? ` — ${message.body}` : ""}
      </a>
    </div>
  );
}

const CHAT_LIST_STEP = 50;
const CHAT_LIST_MAX = 500;
// getChatMessages' default: the newest 200 messages of a thread.
const CHAT_THREAD_LIMIT = 200;

export default async function AdminChatsPage({
  searchParams
}: {
  searchParams: Promise<{ c?: string; filter?: string; q?: string; show?: string }>;
}) {
  const [session, cookieStore, params] = await Promise.all([
    requireRestaurantRole(["restaurant_admin", "owner", "manager"]),
    cookies(),
    searchParams
  ]);
  await requirePlanFeature(session.restaurantId, "chat_inbox");
  const { restaurant } = session;
  const realtimeAccessToken =
    cookieStore.get(accessTokenCookieName)?.value ?? null;
  const filter: ChatConversationFilter | "all" = isChatConversationFilter(
    params.filter
  )
    ? params.filter
    : params.filter === "all"
      ? "all"
      : "open";

  const searchTerm = params.q?.trim() || undefined;
  const selectedId = params.c;
  // Conversation list grows in steps of 50 via "Show older conversations".
  const requestedShow = Number(params.show);
  const listLimit = Number.isInteger(requestedShow)
    ? Math.min(CHAT_LIST_MAX, Math.max(CHAT_LIST_STEP, requestedShow))
    : CHAT_LIST_STEP;
  const [conversations, selected, whatsappIntegration, assignees, metrics] =
    await Promise.all([
    getChatConversations(
      restaurant.id,
      filter === "all" ? undefined : filter,
      searchTerm,
      // One extra row tells us whether older conversations exist.
      listLimit + 1
    ),
    selectedId ? getChatConversation(restaurant.id, selectedId) : null,
    getWhatsAppIntegration(restaurant.id),
    getChatAssignees(restaurant.id),
    getChatMetrics(restaurant.id)
  ]);
  const hasOlderConversations = conversations.length > listLimit;
  const visibleConversations = conversations.slice(0, listLimit);
  const [messages, customerSnapshot] = selected
    ? await Promise.all([
        getChatMessages(restaurant.id, selected.id),
        getChatCustomerSnapshot(restaurant.id, selected.customer_phone)
      ])
    : [[] as ChatMessage[], null];

  // Signed URLs for stored media (bucket is private; links live for an hour).
  const mediaUrls = new Map<string, string>();
  await Promise.all(
    messages
      .filter((message) => message.media_path)
      .map(async (message) => {
        const url = await getChatMediaSignedUrl(
          restaurant.id,
          message.media_path as string
        );
        if (url) {
          mediaUrls.set(message.id, url);
        }
      })
  );

  const formatDateTime = (value: string) =>
    formatRestaurantDateTime(value, restaurant);
  const webConnected =
    whatsappIntegration?.provider === "whatsapp_web" &&
    whatsappIntegration.status === "active";
  const badge = selected
    ? webConnected
      ? { label: "WhatsApp Web connected", className: "bg-mint/20 text-leaf" }
      : windowBadge(selected.last_inbound_at)
    : null;
  const automationPaused = selected
    ? !isChatAutomationActive(selected)
    : false;
  const assigneeNames = new Map(
    assignees.map((assignee) => [
      assignee.user_id,
      assignee.name || assignee.email
    ])
  );
  const canManageAutomation =
    session.role === "owner" || session.role === "restaurant_admin";

  const listHref = (nextFilter: string, conversationId?: string, show?: number) => {
    const query = new URLSearchParams();
    if (nextFilter !== "open") {
      query.set("filter", nextFilter);
    }
    if (searchTerm) {
      query.set("q", searchTerm);
    }
    if (show && show > CHAT_LIST_STEP) {
      query.set("show", String(show));
    }
    if (conversationId) {
      query.set("c", conversationId);
    }
    const suffix = query.toString();
    return suffix ? `/admin/chats?${suffix}` : "/admin/chats";
  };

  const now = new Date();
  const todayKey = getRestaurantDateKey(now, restaurant);
  const yesterdayKey = getRestaurantDateKey(
    new Date(now.getTime() - 24 * 60 * 60 * 1000),
    restaurant
  );
  // WhatsApp-style relative stamp: time today, "Yesterday", else the date.
  const relativeStamp = (value: string) => {
    const key = getRestaurantDateKey(value, restaurant);
    if (key === todayKey) {
      return formatRestaurantTime(value, restaurant);
    }
    if (key === yesterdayKey) {
      return "Yesterday";
    }
    return formatRestaurantDate(value, restaurant);
  };
  const dayLabel = (value: string) => {
    const key = getRestaurantDateKey(value, restaurant);
    if (key === todayKey) {
      return "Today";
    }
    if (key === yesterdayKey) {
      return "Yesterday";
    }
    return formatRestaurantDate(value, restaurant);
  };

  return (
    <div className="space-y-4">
      {/* On phones an open chat takes the whole screen (like WhatsApp), so
          the page chrome above the panel is desktop-only in that state. */}
      <div className={selected ? "hidden space-y-4 lg:block" : "space-y-4"}>
        <WhatsAppSectionNav
          active="inbox"
          canManageAutomation={canManageAutomation}
          integration={whatsappIntegration}
        />
        {/* Stats give way to the chat while one is open, so the whole
            conversation and composer fit on screen. */}
        <div className={`grid-cols-4 gap-2 sm:gap-3 ${selected ? "hidden" : "grid"}`}>
          {[
            ["Open", metrics.open, "All active conversations"],
            ["Needs staff", metrics.handoffs, "AI handoffs waiting"],
            ["Unanswered", metrics.unanswered, "Customer sent the last message"],
            ["AI · 7d", metrics.aiHandled, "Conversations answered by AI"]
          ].map(([label, value, description]) => (
            <div
              className="min-w-0 rounded-2xl border border-stone-200 bg-white px-2.5 py-2 sm:px-4 sm:py-3"
              key={String(label)}
              title={String(description)}
            >
              <p className="truncate text-[10px] font-black uppercase tracking-wide text-stone-500 sm:text-xs">
                {label}
              </p>
              <p className="text-lg font-black text-ink sm:mt-1 sm:text-2xl">{value}</p>
              <p className="hidden text-xs font-semibold text-stone-500 sm:block">
                {description}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="overflow-hidden lg:grid lg:h-[calc(100dvh-15rem)] lg:min-h-[520px] lg:grid-cols-[minmax(300px,380px),1fr] lg:rounded-3xl lg:border lg:border-stone-200 lg:bg-white">
        {/* Conversation list */}
        <div
          className={`min-w-0 flex-col rounded-3xl border border-stone-200 bg-white lg:flex lg:min-h-0 lg:rounded-none lg:border-0 lg:border-r ${
            selected ? "hidden" : "flex"
          }`}
        >
          <div className="space-y-3 border-b border-stone-100 px-3 py-3">
            <div className="flex items-center gap-2">
              <form action="/admin/chats" className="min-w-0 flex-1" method="get">
                {filter !== "open" ? (
                  <input name="filter" type="hidden" value={filter} />
                ) : null}
                <label className="flex items-center gap-2 rounded-full bg-stone-100 px-3 py-2">
                  <Search className="h-4 w-4 shrink-0 text-stone-500" />
                  <input
                    className="w-full min-w-0 bg-transparent text-sm font-semibold outline-none placeholder:text-stone-500"
                    defaultValue={searchTerm ?? ""}
                    name="q"
                    placeholder="Search name or phone"
                    type="search"
                  />
                </label>
              </form>
              <ChatsLive
                realtimeAccessToken={realtimeAccessToken}
                restaurantId={restaurant.id}
                selectedConversationId={selected?.id}
                selectedUnreadCount={selected?.unread_count}
              />
              <ChatRefreshButton />
            </div>
            <div className="-mx-3 flex gap-2 overflow-x-auto px-3 [scrollbar-width:none]">
              {FILTER_TABS.map((tab) => (
                <Link
                  className={`focus-ring shrink-0 rounded-full px-3 py-1 text-xs font-black ${
                    filter === tab.value
                      ? "bg-mint text-leaf"
                      : "bg-stone-100 text-stone-600 hover:bg-stone-200"
                  }`}
                  href={listHref(tab.value)}
                  key={tab.value}
                >
                  {tab.label}
                </Link>
              ))}
            </div>
          </div>

          <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
            {visibleConversations.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
                <MessageCircle className="h-8 w-8 text-stone-300" />
                <p className="text-sm font-bold text-stone-500">
                  No conversations yet
                </p>
                <p className="text-xs font-semibold text-stone-500">
                  Messages customers send to your WhatsApp number will appear
                  here.
                </p>
              </div>
            ) : (
              <ul>
                {visibleConversations.map((conversation) => {
                  const isSelected = selected?.id === conversation.id;
                  const unread = !isSelected && conversation.unread_count > 0;
                  return (
                    <li key={conversation.id}>
                      <Link
                        className={`flex items-center gap-3 px-3 hover:bg-stone-50 ${
                          isSelected ? "bg-stone-100 hover:bg-stone-100" : ""
                        }`}
                        href={listHref(filter, conversation.id, listLimit)}
                      >
                        <ChatAvatar label={conversationLabel(conversation)} />
                        <div className="min-w-0 flex-1 border-b border-stone-100 py-3">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="truncate text-[15px] font-black text-ink">
                              {conversationLabel(conversation)}
                            </span>
                            {conversation.last_message_at ? (
                              <span
                                className={`shrink-0 text-[11px] font-bold ${
                                  unread ? "text-leaf" : "text-stone-500"
                                }`}
                              >
                                {relativeStamp(conversation.last_message_at)}
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-0.5 flex items-center justify-between gap-2">
                            <span
                              className={`truncate text-[13px] ${
                                unread
                                  ? "font-bold text-ink"
                                  : "font-semibold text-stone-500"
                              }`}
                            >
                              {conversation.last_message_preview ?? "—"}
                            </span>
                            {unread ? (
                              <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-leaf px-1.5 text-[11px] font-black text-white">
                                {conversation.unread_count}
                              </span>
                            ) : null}
                          </div>
                          {conversation.handoff_requested_at ||
                          conversation.assigned_to ||
                          conversation.status === "closed" ? (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {conversation.handoff_requested_at ? (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-800">
                                  Needs staff
                                </span>
                              ) : null}
                              {conversation.assigned_to ? (
                                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-black text-blue-700">
                                  {assigneeNames.get(conversation.assigned_to) ?? "Assigned"}
                                </span>
                              ) : null}
                              {conversation.status === "closed" ? (
                                <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-black text-stone-500">
                                  Closed
                                </span>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            {hasOlderConversations ? (
              <div className="px-4 py-3 text-center">
                {listLimit < CHAT_LIST_MAX ? (
                  <Link
                    className="focus-ring inline-flex rounded-full border border-stone-200 px-4 py-2 text-xs font-black text-stone-700 hover:bg-stone-50"
                    href={listHref(filter, selected?.id, listLimit + CHAT_LIST_STEP)}
                  >
                    Show older conversations
                  </Link>
                ) : (
                  <p className="text-xs font-semibold text-stone-500">
                    Showing the latest {CHAT_LIST_MAX}. Search by name or phone to find older chats.
                  </p>
                )}
              </div>
            ) : null}
          </div>
        </div>

        {/* Thread — full screen on phones, right-hand pane on desktop */}
        <div
          className={`min-w-0 flex-col bg-[#efeae2] lg:static lg:z-auto lg:flex lg:h-auto lg:min-h-0 ${
            selected ? "fixed inset-0 z-50 flex h-dvh" : "hidden"
          }`}
        >
          {!selected ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 bg-stone-50 px-6 text-center">
              <MessageCircle className="h-10 w-10 text-stone-300" />
              <p className="text-sm font-bold text-stone-500">
                Select a conversation to start chatting
              </p>
            </div>
          ) : (
            <>
              {/* Chat header */}
              <div className="flex items-center gap-2 border-b border-stone-200 bg-white px-2 py-2 sm:px-4">
                <Link
                  aria-label="Back to conversations"
                  className="focus-ring flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-stone-700 hover:bg-stone-100 lg:hidden"
                  href={listHref(filter, undefined, listLimit)}
                >
                  <ArrowLeft size={22} />
                </Link>
                <ChatAvatar label={conversationLabel(selected)} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-black text-ink">
                    {conversationLabel(selected)}
                  </p>
                  <p className="truncate text-xs font-semibold text-stone-500">
                    +{selected.customer_phone}
                    {badge ? ` · ${badge.label}` : ""}
                  </p>
                </div>
                <form action={setChatAutomationAction}>
                  <input name="conversationId" type="hidden" value={selected.id} />
                  <input
                    name="mode"
                    type="hidden"
                    value={automationPaused ? "resume" : "pause"}
                  />
                  <button
                    className={`focus-ring shrink-0 rounded-full px-3 py-1.5 text-[11px] font-black ${
                      automationPaused
                        ? "bg-leaf text-white"
                        : "border border-amber-300 bg-amber-50 text-amber-800"
                    }`}
                    type="submit"
                  >
                    {automationPaused ? "Resume AI" : "Take over"}
                  </button>
                </form>
                <form action={setChatStatusAction}>
                  <input name="conversationId" type="hidden" value={selected.id} />
                  <input
                    name="status"
                    type="hidden"
                    value={selected.status === "open" ? "closed" : "open"}
                  />
                  <button
                    className="focus-ring shrink-0 rounded-full border border-stone-200 px-3 py-1.5 text-[11px] font-black text-stone-600 hover:bg-stone-50"
                    type="submit"
                  >
                    {selected.status === "open" ? "Close" : "Reopen"}
                  </button>
                </form>
              </div>

              {/* Customer + assignment, collapsed to keep the chat roomy */}
              <details className="group border-b border-stone-200 bg-white text-xs font-semibold text-stone-600">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1 truncate">
                    {selected.handoff_requested_at ? (
                      <span className="font-black text-amber-800">
                        Staff requested: {selected.handoff_reason || "Customer needs help"}
                      </span>
                    ) : selected.assigned_to ? (
                      `Assigned to ${assigneeNames.get(selected.assigned_to) ?? "team member"}`
                    ) : (
                      "Not assigned"
                    )}
                    {customerSnapshot
                      ? ` · ${customerSnapshot.total_orders} orders · ${formatCurrency(
                          Number(customerSnapshot.total_spend),
                          restaurant
                        )}`
                      : " · No orders yet"}
                  </span>
                  <ChevronDown
                    className="shrink-0 text-stone-400 transition group-open:rotate-180"
                    size={16}
                  />
                </summary>
                <div className="space-y-2 px-4 pb-3">
                  <form action={assignChatConversationAction} className="flex items-center gap-2">
                    <input name="conversationId" type="hidden" value={selected.id} />
                    <select
                      className="focus-ring min-w-0 flex-1 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-bold sm:flex-none"
                      defaultValue={selected.assigned_to ?? "unassigned"}
                      name="assignedTo"
                    >
                      <option value="unassigned">Unassigned</option>
                      <option value="me">Assign to me</option>
                      {assignees
                        .filter((assignee) => assignee.user_id !== session.userId)
                        .map((assignee) => (
                          <option key={assignee.user_id} value={assignee.user_id}>
                            {assignee.name || assignee.email}
                          </option>
                        ))}
                    </select>
                    <button
                      className="focus-ring rounded-full bg-ink px-3 py-1.5 text-xs font-black text-white"
                      type="submit"
                    >
                      Assign
                    </button>
                  </form>
                  {customerSnapshot ? (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span className="font-black text-ink">
                        {customerSnapshot.name || "Customer"}
                      </span>
                      <span>{customerSnapshot.total_orders} orders</span>
                      <span>
                        {formatCurrency(Number(customerSnapshot.total_spend), restaurant)}{" "}
                        spent
                      </span>
                      <span>{customerSnapshot.loyalty_points_balance} stamps</span>
                      {customerSnapshot.last_order_at ? (
                        <span>
                          Last order{" "}
                          {formatRestaurantDate(customerSnapshot.last_order_at, restaurant)}
                        </span>
                      ) : null}
                      <Link
                        className="focus-ring font-black text-leaf underline-offset-2 hover:underline"
                        href={`/admin/customers?q=${encodeURIComponent(selected.customer_phone)}`}
                      >
                        View profile →
                      </Link>
                    </div>
                  ) : (
                    <p className="text-stone-500">No orders yet from this number.</p>
                  )}
                </div>
              </details>

              {automationPaused ? (
                <div className="bg-amber-50 px-4 py-1.5 text-center text-[11px] font-black text-amber-800">
                  {selected.automation_paused_until
                    ? `AI paused until ${formatDateTime(selected.automation_paused_until)}`
                    : "AI paused until resumed"}
                </div>
              ) : null}

              {/* Messages */}
              <ChatThreadScroller
                className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-6"
                key={selected.id}
              >
                <div className="space-y-1">
                  {messages.length >= CHAT_THREAD_LIMIT ? (
                    <p className="py-1 text-center text-[11px] font-semibold text-stone-500">
                      Showing the latest {CHAT_THREAD_LIMIT} messages.
                    </p>
                  ) : null}
                  {messages.length === 0 ? (
                    <p className="py-6 text-center text-xs font-semibold text-stone-500">
                      No messages stored yet.
                    </p>
                  ) : (
                    messages.map((message, index) => {
                      const outbound = message.direction === "outbound";
                      const previous = messages[index - 1];
                      const newDay =
                        !previous ||
                        getRestaurantDateKey(previous.created_at, restaurant) !==
                          getRestaurantDateKey(message.created_at, restaurant);
                      const sameSenderAsPrevious =
                        !newDay &&
                        previous?.direction === message.direction &&
                        previous?.sender_type === message.sender_type;
                      return (
                        <div key={message.id}>
                          {newDay ? (
                            <div className="flex justify-center py-2">
                              <span className="rounded-lg bg-white/90 px-3 py-1 text-[11px] font-bold text-stone-600 shadow-sm">
                                {dayLabel(message.created_at)}
                              </span>
                            </div>
                          ) : null}
                          <div
                            className={`flex ${outbound ? "justify-end" : "justify-start"} ${
                              sameSenderAsPrevious ? "" : "pt-1.5"
                            }`}
                          >
                            <div
                              className={`max-w-[85%] rounded-xl px-3 py-1.5 text-ink shadow-sm sm:max-w-[70%] ${
                                outbound ? "bg-[#d9fdd3]" : "bg-white"
                              } ${
                                sameSenderAsPrevious
                                  ? ""
                                  : outbound
                                    ? "rounded-tr-sm"
                                    : "rounded-tl-sm"
                              }`}
                            >
                              {outbound && !sameSenderAsPrevious ? (
                                <p className="text-[11px] font-black text-leaf">
                                  {message.sender_type === "ai"
                                    ? "AI receptionist"
                                    : message.sender_type === "staff" || message.sent_by
                                      ? assigneeNames.get(message.sent_by ?? "") ?? "Staff"
                                      : "System"}
                                </p>
                              ) : null}
                              <ChatMessageContent
                                mediaUrl={mediaUrls.get(message.id)}
                                message={message}
                              />
                              <p
                                className="-mt-0.5 text-right text-[10px] font-semibold text-stone-500"
                                title={formatDateTime(message.created_at)}
                              >
                                {formatRestaurantTime(message.created_at, restaurant)}
                                {outbound && message.status ? (
                                  <span
                                    className={`ml-1 ${
                                      message.status === "read"
                                        ? "text-sky-500"
                                        : message.status === "failed"
                                          ? "text-rose-500"
                                          : ""
                                    }`}
                                  >
                                    {message.status === "sent"
                                      ? "✓"
                                      : message.status === "failed"
                                        ? "✕ failed"
                                        : "✓✓"}
                                  </span>
                                ) : null}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </ChatThreadScroller>

              {/* Composer */}
              <div className="bg-[#f0f2f5] px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-4">
                <ChatComposer
                  conversationId={selected.id}
                  windowOpen={
                    webConnected ||
                    serviceWindowRemainingMs(selected.last_inbound_at) > 0
                  }
                />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const AVATAR_COLORS = [
  "bg-emerald-100 text-emerald-800",
  "bg-sky-100 text-sky-800",
  "bg-amber-100 text-amber-800",
  "bg-rose-100 text-rose-800",
  "bg-violet-100 text-violet-800",
  "bg-teal-100 text-teal-800"
];

function ChatAvatar({ label }: { label: string }) {
  const trimmed = label.trim();
  const isPhone = trimmed.startsWith("+");
  // Array.from keeps emoji names intact instead of splitting surrogates.
  const initial = isPhone ? "" : (Array.from(trimmed)[0] ?? "").toUpperCase();
  let hash = 0;
  for (const char of trimmed) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  }
  return (
    <span
      aria-hidden="true"
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-base font-black ${
        AVATAR_COLORS[hash % AVATAR_COLORS.length]
      }`}
    >
      {initial || <UserRound size={22} />}
    </span>
  );
}

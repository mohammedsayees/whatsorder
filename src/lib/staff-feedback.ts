// Staff feedback (staff/admin path): ideas, process problems, customer
// feedback and complaints sent from the staff link, optionally anonymously or
// to the owner only. Pure helpers shared by the staff page, the dashboard,
// the morning summary and tests. See docs/STAFF_FEEDBACK.md.

export const FEEDBACK_CATEGORIES = ["idea", "process", "customer", "complaint", "other"] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  idea: "Idea to save money or waste",
  process: "Process problem",
  customer: "Customer feedback",
  complaint: "Complaint",
  other: "Other"
};

/** Example shown in the empty message box, so staff know what helps. */
export const FEEDBACK_PLACEHOLDERS: Record<FeedbackCategory, string> = {
  idea: "e.g. We throw away milk every Friday. Could we order less on Thursdays?",
  process: "e.g. Delivery orders wait at the counter because nobody calls the rider.",
  customer: "e.g. Three customers this week said the karak is too sweet.",
  complaint: "e.g. Breaks are often cut short on busy evenings.",
  other: "Tell us what's on your mind."
};

/** Short form used inside alerts: "Ali Khan sent an idea". */
const CATEGORY_NOUNS: Record<FeedbackCategory, string> = {
  idea: "an idea",
  process: "a process problem",
  customer: "customer feedback",
  complaint: "a complaint",
  other: "a message"
};

export const FEEDBACK_STATUSES = ["new", "looking", "done", "not_now"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

export const FEEDBACK_STATUS_LABELS: Record<FeedbackStatus, string> = {
  new: "Received",
  looking: "Looking into it",
  done: "Done",
  not_now: "Not now"
};

export const FEEDBACK_MESSAGE_MAX = 1000;
export const FEEDBACK_REPLY_MAX = 500;
/** Messages one person can send per day, anonymous ones included. */
export const FEEDBACK_DAILY_LIMIT = 5;
/** How far back "My messages" looks on the staff page. */
export const FEEDBACK_HISTORY_DAYS = 90;

export type StaffFeedback = {
  id: string;
  staff_id: string | null;
  anonymous: boolean;
  category: FeedbackCategory;
  message: string;
  owner_only: boolean;
  status: FeedbackStatus;
  reply: string | null;
  replied_at: string | null;
  acted_on: boolean;
  created_at: string;
  updated_at: string;
};

export type FeedbackInput = {
  category: FeedbackCategory;
  message: string;
  anonymous: boolean;
  ownerOnly: boolean;
};

export function isFeedbackCategory(value: string): value is FeedbackCategory {
  return (FEEDBACK_CATEGORIES as ReadonlyArray<string>).includes(value);
}

export function isFeedbackStatus(value: string): value is FeedbackStatus {
  return (FEEDBACK_STATUSES as ReadonlyArray<string>).includes(value);
}

export function validateFeedback(input: {
  category: string;
  message: string;
  anonymous: boolean;
  ownerOnly: boolean;
}): { ok: true; value: FeedbackInput } | { ok: false; error: string } {
  if (!isFeedbackCategory(input.category)) return { ok: false, error: "Choose what this is about." };
  const message = input.message.replace(/\r\n/g, "\n").trim();
  if (!message) return { ok: false, error: "Write your message." };
  if (message.length > FEEDBACK_MESSAGE_MAX) {
    return { ok: false, error: `Keep it under ${FEEDBACK_MESSAGE_MAX} characters.` };
  }
  return { ok: true, value: { category: input.category, message, anonymous: input.anonymous, ownerOnly: input.ownerOnly } };
}

/** Start of the UTC day, the unit anonymous messages are stored in. */
export function utcDayStartIso(now: Date): string {
  return `${now.toISOString().slice(0, 10)}T00:00:00.000Z`;
}

function link(appUrl: string): string {
  return `${appUrl.replace(/\/+$/, "")}/admin/staff/feedback`;
}

/**
 * Instant alert for a named, not owner-only message. Never carries the
 * message text: alert groups get forwarded.
 */
export function feedbackAlert(input: {
  staffName: string;
  restaurantName: string;
  category: FeedbackCategory;
  appUrl: string;
}): string {
  return `💬 ${input.restaurantName}: ${input.staffName} sent ${CATEGORY_NOUNS[input.category]}. Review it in Staff → Feedback: ${link(input.appUrl)}`;
}

/**
 * Morning summary of anonymous and owner-only messages, which never get an
 * instant alert (timing could identify the sender; managers may be on the
 * alert numbers). Counts only.
 */
export function feedbackDigestMessage(input: {
  restaurantName: string;
  total: number;
  anonymous: number;
  ownerOnly: number;
  appUrl: string;
}): string {
  const parts = [
    input.anonymous ? `${input.anonymous} anonymous` : null,
    input.ownerOnly ? `${input.ownerOnly} for the owner only` : null
  ].filter(Boolean);
  const noun = input.total === 1 ? "new staff message" : "new staff messages";
  const detail = parts.length ? ` (${parts.join(", ")})` : "";
  const verb = input.total === 1 ? "it" : "them";
  return `📮 ${input.restaurantName}: ${input.total} ${noun}${detail}. Review ${verb} in Staff → Feedback: ${link(input.appUrl)}`;
}

/** WhatsApp to a named sender when management replies. */
export function feedbackReplyMessage(input: {
  staffName: string;
  restaurantName: string;
  category: FeedbackCategory;
  status: FeedbackStatus;
  reply: string;
}): string {
  const firstName = input.staffName.trim().split(/\s+/)[0] || input.staffName;
  return [
    `Hi ${firstName}, ${input.restaurantName} replied to your ${FEEDBACK_CATEGORY_LABELS[input.category].toLowerCase()} (${FEEDBACK_STATUS_LABELS[
      input.status
    ].toLowerCase()}):`,
    input.reply,
    "Thank you for speaking up. Details are on your staff page."
  ].join("\n");
}

export type FeedbackSummary = {
  total: number;
  anonymousCount: number;
  actedOnCount: number;
  waiting: number;
};

/** Below this many messages a percentage misleads ("100% anonymous" from one message). */
export const FEEDBACK_SHARE_MIN = 5;

/** "1 of 3" for small numbers, "40%" once there are enough messages, "–" for none. */
export function formatFeedbackShare(count: number, total: number): string {
  if (total === 0) return "–";
  if (total < FEEDBACK_SHARE_MIN) return `${count} of ${total}`;
  return `${Math.round((count / total) * 100)}%`;
}

/** Shown under the reply box: a closed message needs a reason, or staff stop sharing. */
export const FEEDBACK_REPLY_HINTS: Partial<Record<FeedbackStatus, string>> = {
  not_now: "Say why, and when you might look at it again. It helps staff keep sharing.",
  done: "Say what changed. It shows staff their ideas make a difference."
};

/** Header numbers for the dashboard: last 30 days, plus everything still waiting. */
export function summarizeFeedback(rows: ReadonlyArray<Pick<StaffFeedback, "anonymous" | "acted_on" | "status" | "created_at">>, now: Date): FeedbackSummary {
  const since = now.getTime() - 30 * 86_400_000;
  const recent = rows.filter((row) => new Date(row.created_at).getTime() >= since);
  return {
    total: recent.length,
    anonymousCount: recent.filter((row) => row.anonymous).length,
    actedOnCount: recent.filter((row) => row.acted_on).length,
    waiting: rows.filter((row) => row.status === "new").length
  };
}

/**
 * Phone notification when management replies. Carries no message or reply
 * text: lock screens are seen by others, and the sender may be anonymous.
 */
export function feedbackReplyPushPayload(input: { restaurantName: string; feedbackId: string }) {
  return {
    title: `💬 Reply from ${input.restaurantName}`,
    body: "Management replied to your message. Tap to read it on your staff page.",
    tag: `feedback-reply-${input.feedbackId}`
  };
}

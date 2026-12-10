import { describe, expect, it } from "vitest";

import {
  FEEDBACK_MESSAGE_MAX,
  feedbackAlert,
  feedbackDigestMessage,
  feedbackReplyMessage,
  feedbackReplyPushPayload,
  FEEDBACK_CATEGORIES,
  FEEDBACK_PLACEHOLDERS,
  FEEDBACK_REPLY_HINTS,
  formatFeedbackShare,
  summarizeFeedback,
  utcDayStartIso,
  validateFeedback
} from "@/lib/staff-feedback";

describe("validateFeedback", () => {
  it("accepts a message and trims it", () => {
    expect(validateFeedback({ category: "idea", message: "  Order less milk  ", anonymous: true, ownerOnly: false })).toEqual({
      ok: true,
      value: { category: "idea", message: "Order less milk", anonymous: true, ownerOnly: false }
    });
  });

  it("refuses an unknown type, a blank message and an over-long one", () => {
    expect(validateFeedback({ category: "gossip", message: "x", anonymous: false, ownerOnly: false })).toMatchObject({ ok: false });
    expect(validateFeedback({ category: "idea", message: " \n ", anonymous: false, ownerOnly: false })).toEqual({
      ok: false,
      error: "Write your message."
    });
    expect(
      validateFeedback({ category: "idea", message: "x".repeat(FEEDBACK_MESSAGE_MAX + 1), anonymous: false, ownerOnly: false })
    ).toMatchObject({ ok: false });
  });
});

describe("messages", () => {
  it("names the sender and type but never the text in the instant alert", () => {
    expect(feedbackAlert({ staffName: "Ali Khan", restaurantName: "Café", category: "idea", appUrl: "https://app.example/" })).toBe(
      "💬 Café: Ali Khan sent an idea. Review it in Staff → Feedback: https://app.example/admin/staff/feedback"
    );
    expect(feedbackAlert({ staffName: "Ali", restaurantName: "Café", category: "complaint", appUrl: "https://a.b" })).toContain(
      "sent a complaint"
    );
  });

  it("summarises anonymous and owner-only messages as counts", () => {
    expect(feedbackDigestMessage({ restaurantName: "Café", total: 3, anonymous: 2, ownerOnly: 1, appUrl: "https://a.b" })).toBe(
      "📮 Café: 3 new staff messages (2 anonymous, 1 for the owner only). Review them in Staff → Feedback: https://a.b/admin/staff/feedback"
    );
    expect(feedbackDigestMessage({ restaurantName: "Café", total: 1, anonymous: 1, ownerOnly: 0, appUrl: "https://a.b" })).toBe(
      "📮 Café: 1 new staff message (1 anonymous). Review it in Staff → Feedback: https://a.b/admin/staff/feedback"
    );
  });

  it("writes the reply to a named sender", () => {
    const message = feedbackReplyMessage({
      staffName: "Ali Khan",
      restaurantName: "Café",
      category: "idea",
      status: "done",
      reply: "Good catch, we changed the order."
    });
    expect(message).toContain("Hi Ali, Café replied to your idea to save money or waste (done):");
    expect(message).toContain("Good catch, we changed the order.");
  });
});

describe("summarizeFeedback", () => {
  const now = new Date("2026-12-09T10:00:00Z");
  const row = (overrides: Partial<{ anonymous: boolean; acted_on: boolean; status: "new" | "done"; created_at: string }>) => ({
    anonymous: false,
    acted_on: false,
    status: "done" as const,
    created_at: "2026-12-05T10:00:00Z",
    ...overrides
  });

  it("counts the last 30 days and everything still waiting", () => {
    expect(
      summarizeFeedback(
        [
          row({ anonymous: true, status: "new" }),
          row({ acted_on: true }),
          row({}),
          row({ anonymous: true }),
          row({ created_at: "2026-10-01T00:00:00Z", status: "new" })
        ],
        now
      )
    ).toEqual({ total: 4, anonymousCount: 2, actedOnCount: 1, waiting: 2 });
  });

  it("has no shares without recent messages", () => {
    expect(summarizeFeedback([], now)).toEqual({ total: 0, anonymousCount: 0, actedOnCount: 0, waiting: 0 });
  });
});

describe("utcDayStartIso", () => {
  it("cuts to the UTC day", () => {
    expect(utcDayStartIso(new Date("2026-12-09T23:59:00+04:00"))).toBe("2026-12-09T00:00:00.000Z");
  });
});

describe("reply notification and placeholders", () => {
  it("never puts the message or reply on the lock screen", () => {
    expect(feedbackReplyPushPayload({ restaurantName: "Café", feedbackId: "f1" })).toEqual({
      title: "💬 Reply from Café",
      body: "Management replied to your message. Tap to read it on your staff page.",
      tag: "feedback-reply-f1"
    });
  });

  it("has an example for every type", () => {
    for (const category of FEEDBACK_CATEGORIES) expect(FEEDBACK_PLACEHOLDERS[category].length).toBeGreaterThan(10);
  });
});

describe("formatFeedbackShare", () => {
  it("shows counts until there are enough messages for a percentage", () => {
    expect(formatFeedbackShare(0, 0)).toBe("–");
    expect(formatFeedbackShare(1, 1)).toBe("1 of 1");
    expect(formatFeedbackShare(0, 4)).toBe("0 of 4");
    expect(formatFeedbackShare(2, 5)).toBe("40%");
    expect(formatFeedbackShare(1, 3 * 3)).toBe("11%");
  });
});

describe("reply hints", () => {
  it("asks for a reason when closing a message, and nothing otherwise", () => {
    expect(FEEDBACK_REPLY_HINTS.not_now).toMatch(/why/);
    expect(FEEDBACK_REPLY_HINTS.done).toMatch(/changed/);
    expect(FEEDBACK_REPLY_HINTS.new).toBeUndefined();
    expect(FEEDBACK_REPLY_HINTS.looking).toBeUndefined();
  });
});

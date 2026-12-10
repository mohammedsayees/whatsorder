# Staff feedback: product spec (v1)

Status: built behind the staff link and Staff → Feedback (Dec 2026). Owner: product.
Path: staff/admin only. Nothing in the customer bundle changes.

## 1. Problem

In a 5–20 person restaurant, the people who first see waste, slow processes,
recurring customer complaints and staff conflict are front-line staff. Today
that knowledge reaches the owner only if someone says it face to face or posts
it in a WhatsApp group. Both are public, easy to forget, and risky for staff
whose visa and job depend on the person they would be criticising. The result:
owners hear about problems late (after the waste, after the resignation) and
never hear the cheap, specific ideas that save money.

## 2. Goal and non-goals

**Goal:** give every staff member a private, low-effort way to send ideas,
process problems, customer feedback and complaints to management, optionally
anonymously, and close the loop so they see what happened.

**Non-goals (v1):**
- Not a formal grievance or whistle-blowing procedure. The UI doesn't say so:
  a legal warning next to the send button made staff hesitate (found in testing).
- No public board, voting, points or rewards (they create politics in small teams).
- No two-way chat threads (that becomes a second WhatsApp).
- No voice notes, translation or AI tagging (v2, once usage is proven).

## 3. Users

| User | Need |
|---|---|
| Staff member (kitchen, counter, rider) | Say something without fear, in under a minute, from the staff link they already use. Know it was read. |
| Owner | See every message, especially complaints about managers. Spot money-saving ideas. Show staff they listen. |
| Manager | Handle day-to-day process feedback without seeing what was sent to the owner only. |

## 4. Key decisions and trade-offs

1. **Reuse the staff link.** No new app or login: the private, phone-locked
   `/staff/<token>` page already carries roster, leave, advances and payslips.
   Adoption beats features.
2. **Anonymous by choice, honest about the limits.** Anonymous messages store no
   staff ID. But in a team of 10, timing and wording identify people more than
   the database does, so:
   - anonymous messages show the **date only**, never the time (the stored
     timestamp is truncated to the day);
   - anonymous messages never trigger an **instant** alert; they arrive in a
     next-morning summary with other messages;
   - before sending, staff read a short, reassuring note: *"Your name won't
     be saved. Management sees only the date, not the time."* (An earlier
     version also warned that wording could identify the sender; in testing
     it read as a reason not to send, so it was cut. The protections above
     don't depend on it.)
3. **Anonymous, but not unaccountable.** Only a valid, phone-locked staff link
   can send, so outsiders can't spam. A daily cap (5 messages per person,
   anonymous ones included) limits abuse.
4. **Receipts without identity.** An anonymous message stores a per-message
   keyed hash of (staff ID, message ID). The restaurant can't link two anonymous
   messages to each other or to a person; the sender's own staff page can
   recompute the hash to show *their* messages' status and reply. (The platform
   operator, who holds the key, could in principle; the restaurant cannot.)
5. **"Owner only."** A message about a manager must not reach that manager.
   Owner-only messages are hidden from the manager role in the app and in RLS,
   and are never sent as an instant alert (the alert numbers or group may
   include managers); the morning summary gives only a count.
6. **Close the loop.** Every message has a status staff can see:
   *Received → Looking into it → Done / Not now*, plus an optional reply.
   Named senders also get the reply on WhatsApp. Anyone who turned on phone
   alerts (named or anonymous) gets a push saying a reply is waiting, with no text. "Acted on" is a separate
   tick so the owner can count ideas that changed something.
7. **Alerts never contain the message text.** WhatsApp groups get forwarded.

## 5. User stories and acceptance criteria

**S1. Send feedback (staff).**
As a staff member, I can pick a type (Idea to save money or waste, Process
problem, Customer feedback, Complaint, Other), write up to 1000 characters, and
send it.
- Form lives on the staff page under "Ideas & feedback".
- Empty message → error, nothing saved.
- Works only on the phone the link is locked to (same rule as leave).
- After sending: confirmation, and the message appears in "My messages" as *Received*.

**S2. Send anonymously.**
- "Send without my name" toggle, off by default, with the honesty note visible when on.
- Saved row has `staff_id = null`, `created_at` truncated to the UTC day, and a receipt hash.
- Dashboard shows "Anonymous" and the date only.
- No instant WhatsApp alert.

**S3. Send to owner only.**
- "Only the owner can read this" toggle.
- Managers never see the row in Staff → Feedback or in the dashboard banner count; RLS restricts the `manager` role to `owner_only = false`.
- No instant alert; counted in the morning summary.

**S4. Daily cap.**
- A 6th message from the same person on the same day is refused with a friendly message. Anonymous messages count toward the cap (via the receipt hash).

**S5. Alerts.**
- Named, not-owner-only message → instant WhatsApp to the alert numbers/group (Staff → Attendance): `💬 Café: Ali Khan sent an idea. Review it in Staff → Feedback: <link>`. No message text.
- Anonymous and owner-only messages → one summary per restaurant from the morning notifications job: `📮 Café: 3 new staff messages (2 anonymous, 1 for the owner only). Review them in Staff → Feedback: <link>`.
- Each message is included in at most one summary (`digest_sent_at`).
- No alert numbers set → nothing sent; the dashboard banner still shows.

**S6. Review (owner / manager).**
- Staff → Feedback lists messages newest first with filters (status, type), sender ("Anonymous" or name), date, owner-only badge.
- Each message: change status, write a reply (≤ 500 chars), tick "Acted on".
- Saving a reply on a named message sends it on WhatsApp, with the manual WhatsApp link fallback used elsewhere.
- Saving a reply also sends a push notification ("Management replied to your message") to the sender's phone if they enabled staff alerts. For anonymous messages the server finds the sender by checking the receipt against the restaurant's staff; the identity is never returned to the dashboard.
- Replying to a *Received* message moves it to *Looking into it* unless another status is chosen.
- Filter chips scroll sideways on phones instead of wrapping.
- Header strip: messages in the last 30 days, share anonymous, share acted on. Below 5 messages these show as counts ("1 of 1"), because a percentage of one message misleads.
- Choosing *Not now* or *Done* shows a hint under the reply box: say why / say what changed. A closed message with no reason reads as a brush-off.
- Dashboard home shows "N new staff messages" when any are *Received*.

**S7. See what happened (staff).**
- "My messages" lists the person's own messages (named, and anonymous via receipt) from the last 90 days with status and reply.

## 6. Data

`staff_feedback` (one row per message, tenant-scoped by `restaurant_id`):
`id, restaurant_id, staff_id (null when anonymous), anonymous, receipt_hash,
category, message (≤1000), owner_only, status (new|looking|done|not_now),
reply (≤500), replied_at, replied_by_user_id, acted_on, digest_sent_at,
created_at, updated_at`.

- Writes: service role only (server actions). No insert/update policies.
- Reads: owner/restaurant_admin see all rows of their restaurant; manager sees `owner_only = false` rows. No super-admin read.
- Check constraints enforce: anonymous ⇔ `staff_id is null` ⇔ `receipt_hash is not null`; anonymous rows have a day-truncated `created_at`.
- Migration self-verifies (no write policies, no anon/authenticated write grants).

## 7. Success metrics

| Layer | Metric | Initial target |
|---|---|---|
| Adoption | Active staff who send ≥ 1 message in 30 days | 40% |
| Trust | Share of messages sent anonymously, over time | Falling trend |
| Responsiveness | Median time to first status change | < 48 h |
| Loop closed | Messages marked "Acted on" | ≥ 25% |
| Business | AED saved / waste reduced from acted-on ideas (owner-reported) | Named examples |
| Retention | Staff turnover, senders vs non-senders | Watch, correlational |

## 8. Risks

| Risk | Mitigation |
|---|---|
| Owner ignores messages → staff stop | Visible status, banner, morning summary, "acted on" metric |
| Anonymity broken by timing | Date-only display, no instant alert, honest copy |
| Abusive or false anonymous complaints | Link-only sending, daily cap; owner can mark *Not now*; no auto-action on content |
| Manager sees complaint about themselves | Owner-only flag enforced in app and RLS; no instant alert |
| Confused with legal grievance | Positioned as everyday ideas and issues (examples in the text box); no legal copy in the form, which added friction |

## 9. Later (v2 candidates)

Voice notes; translation + one-line AI summary and money/waste tagging;
monthly "You said, we did" message to all staff; per-category routing
(customer feedback to the floor manager); trend view by category.

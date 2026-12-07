import assert from "node:assert/strict";
import test from "node:test";
import { groupList, recipientJid } from "./recipients.mjs";

test("phone numbers and group ids map to JIDs", () => {
  assert.equal(recipientJid("971 50 123 4567"), "971501234567@s.whatsapp.net");
  assert.equal(recipientJid("120363025246125486@g.us"), "120363025246125486@g.us");
  assert.equal(recipientJid("971501234567-1609459200@g.us"), "971501234567-1609459200@g.us");
  assert.equal(recipientJid("123"), null);
  assert.equal(recipientJid("abc@g.us"), null);
  assert.equal(recipientJid("971501234567@s.whatsapp.net"), null);
  assert.equal(recipientJid(""), null);
});

test("lists groups by name", () => {
  assert.deepEqual(
    groupList({
      "2@g.us": { id: "120363000000000002@g.us", subject: "Staff", participants: [{}, {}] },
      "1@g.us": { id: "120363000000000001@g.us", subject: "Managers", participants: [{}] },
      bad: { id: "nope" }
    }),
    [
      { id: "120363000000000001@g.us", name: "Managers", size: 1 },
      { id: "120363000000000002@g.us", name: "Staff", size: 2 }
    ]
  );
});

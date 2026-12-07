// Who a message can go to: a phone number (digits, sent to <digits>@s.whatsapp.net)
// or a WhatsApp group the linked number is in (<id>@g.us, used for staff alerts).

const groupJidPattern = /^\d{5,30}(-\d{1,20})?@g\.us$/;

/** The WhatsApp JID for a recipient, or null when it isn't a phone number or group id. */
export function recipientJid(raw) {
  const value = String(raw ?? "").trim();
  if (groupJidPattern.test(value)) return value;
  if (value.includes("@")) return null;
  const digits = value.replace(/\D/g, "");
  return digits.length >= 6 && digits.length <= 20 ? `${digits}@s.whatsapp.net` : null;
}

/** Groups the linked number is in, as [{ id, name, size }], sorted by name. */
export function groupList(participating) {
  return Object.values(participating ?? {})
    .filter((group) => group && typeof group.id === "string" && groupJidPattern.test(group.id))
    .map((group) => ({
      id: group.id,
      name: String(group.subject ?? "").slice(0, 100) || "Unnamed group",
      size: Array.isArray(group.participants) ? group.participants.length : 0
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

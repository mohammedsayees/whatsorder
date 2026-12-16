import { toE164 } from "@/lib/owner-whatsapp-login/phone";

export const STAFF_PENDING = "wo_staff_signup";

export function parseStaffRegistration(value: Record<string, unknown> | null) {
  const read = (key: string) => typeof value?.[key] === "string" ? value[key].trim() : "";
  const business = read("business");
  const owner = read("owner");
  const mobile = toE164(read("mobile"))?.slice(1);
  const email = read("email").toLowerCase();
  if (![business, owner].every(name => name.length >= 2 && name.length <= 100 && !/[\r\n\t]/.test(name)) ||
    !mobile || !/^9715\d{8}$/.test(mobile) || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return { business, owner, mobile, email };
}

export const signupErrors = {
  invalid: "Enter both names, a valid email and a UAE mobile number.",
  limited: "Too many requests. Try again in 15 minutes.",
  send: "Could not send the email. Wait a minute and try again.",
  invite: "This account already has a Staff invitation. Open your invitation email or contact support.",
  retry: "Could not complete setup. Request a new email to try again.",
  expired: "This link has expired or belongs to another browser. Request a new email here.",
  unavailable: "Setup is temporarily unavailable. Please try again later."
};
export type StaffSignupError = keyof typeof signupErrors;

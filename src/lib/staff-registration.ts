import { toE164 } from "@/lib/owner-whatsapp-login/phone";

export const STAFF_PENDING = "wo_staff_signup";

export function parseStaffContact(value: Record<string, unknown> | null) {
  const read = (key: string) => typeof value?.[key] === "string" ? value[key].trim() : "";
  const business = read("business");
  const owner = read("owner");
  const mobile = toE164(read("mobile"))?.slice(1);
  if (![business, owner].every(name => name.length >= 2 && name.length <= 100 && !/[\r\n\t]/.test(name)) ||
    !mobile || !/^9715\d{8}$/.test(mobile)) return null;
  return { business, owner, mobile };
}

export function parseStaffRegistration(value: Record<string, unknown> | null) {
  const contact = parseStaffContact(value);
  const email = typeof value?.email === "string" ? value.email.trim().toLowerCase() : "";
  if (!contact || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return { ...contact, email };
}

export const signupErrors = {
  invalid: "Enter both names, a valid email and a UAE mobile number.",
  limited: "Too many requests. Try again in 15 minutes.",
  send: "Could not send the email. Try Google or request another email later.",
  quota: "The email sending limit has been reached. Continue with Google or try email later.",
  contact: "Enter both names and a valid UAE mobile number.",
  google: "Google sign-in was cancelled or could not finish. Try again in the same browser.",
  missing: "No active restaurant was found for this Google account. Choose another account or start a Staff trial.",
  invite: "This account already has a Staff invitation. Open your invitation email or contact support.",
  retry: "Could not complete setup. Please try again.",
  expired: "This link has expired or belongs to another browser. Please start again.",
  unavailable: "Setup is temporarily unavailable. Please try again later."
};
export type StaffSignupError = keyof typeof signupErrors;

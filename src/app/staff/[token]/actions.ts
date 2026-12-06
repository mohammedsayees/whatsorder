"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import {
  STAFF_DEVICE_COOKIE,
  STAFF_TOKEN_PATTERN,
  bindStaffPortalDevice,
  hashStaffDeviceSecret,
  newStaffDeviceSecret
} from "@/lib/staff-portal-data";

export type ActivateStaffLinkState = { error?: string };

// 400 days: the longest cookie lifetime browsers accept.
const DEVICE_COOKIE_MAX_AGE = 400 * 24 * 60 * 60;

/** Lock the staff link to this phone (first tap wins). */
export async function activateStaffLinkAction(
  _previous: ActivateStaffLinkState,
  formData: FormData
): Promise<ActivateStaffLinkState> {
  const token = String(formData.get("token") ?? "");
  if (!STAFF_TOKEN_PATTERN.test(token)) return { error: "This link is not valid." };

  const jar = await cookies();
  const existing = jar.get(STAFF_DEVICE_COOKIE)?.value;
  const existingHash = hashStaffDeviceSecret(existing);
  const device = existingHash ? { secret: existing as string, hash: existingHash } : newStaffDeviceSecret();

  let result;
  try {
    result = await bindStaffPortalDevice(token, device.hash);
  } catch {
    return { error: "Something went wrong. Please try again." };
  }
  if (result === "not_found") return { error: "This link is no longer active. Ask your manager for a new one." };
  if (result === "other_device") {
    return { error: "This link is already active on another phone. Ask your manager to reset it." };
  }

  jar.set(STAFF_DEVICE_COOKIE, device.secret, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/staff",
    maxAge: DEVICE_COOKIE_MAX_AGE
  });
  revalidatePath(`/staff/${token}`);
  return {};
}

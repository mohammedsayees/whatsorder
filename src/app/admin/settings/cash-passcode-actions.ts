"use server";

import {
  checkCashPasscode,
  hasCashPasscode,
  removeCashPasscode,
  saveCashPasscode
} from "@/lib/cash-passcode";
import { checkPasswordLoginAttempt, requestClientIp } from "@/lib/password-login-limit";
import { newPinError } from "@/lib/staff-page-pin";
import { createEphemeralAuthClient, getSupabaseAdmin } from "@/lib/supabase";
import { requireRestaurantRole, type RestaurantAdminSession } from "@/lib/super-admin-auth";

export type CashPasscodeFormState = { error?: string; success?: string };

/** For a forgotten passcode: the owner's own login password, under the normal sign-in limits. */
async function loginPasswordError(session: RestaurantAdminSession, password: string) {
  const admin = getSupabaseAdmin();
  const authClient = createEphemeralAuthClient();
  if (!admin || !authClient) return "Your password could not be checked. Try again.";
  if (!password || !session.email) return "Enter your login password.";
  const attempt = await checkPasswordLoginAttempt(admin, {
    ip: await requestClientIp(),
    email: session.email
  });
  if (!attempt.ok) return attempt.error;
  const { data, error } = await authClient.auth.signInWithPassword({
    email: session.email,
    password
  });
  if (error || data.user?.id !== session.userId) return "That login password is wrong.";
  // Only proved who is asking; don't leave a second login behind.
  await authClient.auth.signOut({ scope: "local" });
  return null;
}

/**
 * Set, change or remove the passcode that reveals expected cash. Owners and
 * admins only. Once one is set, being logged in is not enough to change it
 * (the till may be left logged in): it takes the current passcode, or the
 * owner's login password if it was forgotten.
 */
export async function saveCashPasscodeAction(
  _previous: CashPasscodeFormState,
  formData: FormData
): Promise<CashPasscodeFormState> {
  const session = await requireRestaurantRole(["owner", "restaurant_admin"]);
  const text = (key: string) => String(formData.get(key) ?? "");
  const remove = formData.get("remove") === "1";
  const passcode = text("passcode").trim();

  if (!remove) {
    const problem = newPinError(passcode);
    if (problem) return { error: problem };
    if (passcode !== text("passcode_confirm").trim()) {
      return { error: "The two passcodes don't match." };
    }
  }

  try {
    const alreadySet = await hasCashPasscode(session.restaurantId);
    if (alreadySet) {
      if (formData.get("forgot") === "on") {
        const problem = await loginPasswordError(session, text("login_password").slice(0, 200));
        if (problem) return { error: problem };
      } else {
        const check = await checkCashPasscode(session.restaurantId, text("current_passcode").trim());
        if (!check.ok) return { error: check.error };
      }
    }
    if (remove) {
      await removeCashPasscode(session.restaurantId);
    } else if (!(await saveCashPasscode(session, passcode, alreadySet))) {
      return { error: "A passcode was just set on another login. Refresh the page." };
    }
  } catch {
    return { error: "The passcode could not be saved. Please try again." };
  }

  return {
    success: remove
      ? "Passcode removed. Managers and owners see expected cash again."
      : "Passcode saved. Expected cash is now hidden until it is typed."
  };
}

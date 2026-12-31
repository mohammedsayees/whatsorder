import { NextResponse } from "next/server";
import { checkCashPasscode, endCashReveal, startCashReveal } from "@/lib/cash-passcode";
import { resolveRestaurantAdminSession } from "@/lib/super-admin-auth";

// Shows (POST) or hides (DELETE) expected cash for this login on this device.
//
// An endpoint, not a server action: a server action that changes a cookie
// sends the refreshed page back inside its own response, and on the shifts
// page that could stay undrawn until the dashboard's 15-second poll. The forms
// call this, then refresh the page themselves.

async function currentSession() {
  const { session } = await resolveRestaurantAdminSession();
  return session && !session.restaurant.jobs_only && !session.restaurant.staff_only ? session : null;
}

const signedOut = () =>
  NextResponse.json({ error: "Sign in again to continue." }, { status: 401 });

export async function POST(request: Request) {
  const session = await currentSession();
  if (!session) return signedOut();
  const body = (await request.json().catch(() => null)) as { passcode?: unknown } | null;
  const passcode = typeof body?.passcode === "string" ? body.passcode.trim() : "";
  const check = await checkCashPasscode(session.restaurantId, passcode);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
  await startCashReveal(session, check.hash);
  return NextResponse.json({ success: "Expected cash shown." });
}

export async function DELETE() {
  if (!(await currentSession())) return signedOut();
  await endCashReveal();
  return NextResponse.json({ success: "Expected cash hidden." });
}

import { NextResponse } from "next/server";
import { processOrderNotifications } from "@/lib/notification-jobs";
import { processCustomerCreditReminders } from "@/lib/customer-credit-reminders";
import { processStaffFeedbackDigest } from "@/lib/staff-feedback-digest";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const [orders, customerCredit, staffFeedback] = await Promise.all([
      processOrderNotifications(),
      processCustomerCreditReminders(),
      // Its own failure must not fail the order and credit jobs.
      processStaffFeedbackDigest().catch(() => ({ error: "Staff feedback digest failed" }))
    ]);
    return NextResponse.json({ orders, customerCredit, staffFeedback });
  } catch {
    return NextResponse.json({ error: "Notification worker failed" }, { status: 500 });
  }
}

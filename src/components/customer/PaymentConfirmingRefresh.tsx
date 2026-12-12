"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { pollPayment } from "@/lib/payment-poll";

export function PaymentConfirmingRefresh({ url }: { url: string }) {
  const router = useRouter();
  useEffect(() => pollPayment(url, () => router.refresh()), [router, url]);
  return null;
}

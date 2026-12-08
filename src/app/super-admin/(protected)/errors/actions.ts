"use server";

import { revalidatePath } from "next/cache";
import { setErrorGroupResolved } from "@/lib/error-monitoring-data";
import { requireSuperAdmin } from "@/lib/super-admin-auth";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function setErrorGroupResolvedAction(formData: FormData) {
  await requireSuperAdmin();
  const id = String(formData.get("id") ?? "");
  const resolved = formData.get("resolved") === "true";
  if (!UUID_PATTERN.test(id)) {
    return;
  }
  await setErrorGroupResolved(id, resolved);
  revalidatePath("/super-admin/errors");
}

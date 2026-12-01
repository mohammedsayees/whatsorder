import "server-only";

import { cookies } from "next/headers";

import {
  demoClaimCookieName,
  hashDemoClaimToken,
  parseDemoClaimCookie
} from "@/lib/demo-claim";
import { isCountryCode } from "@/lib/localization";
import { normalizeStoreSlug, storeSlugAlternatives, storeSlugError } from "@/lib/store-slug";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { CountryCode } from "@/lib/types";

export type ClaimableDemo = {
  id: string;
  name: string;
  slug: string;
  countryCode: CountryCode;
  claimToken: string;
  /** WhatsApp number the owner gave while building the demo, if any. */
  ownerPhone: string | null;
};

// Resolves the demo restaurant this browser built, from the private httpOnly
// claim cookie. The token is checked against the stored hash (not just the
// restaurant id in the cookie) so nobody can read another demo's details by
// editing the cookie. The claim RPC re-checks everything atomically.
export async function getClaimableDemo(): Promise<ClaimableDemo | null> {
  const admin = getSupabaseAdmin();
  const cookieStore = await cookies();
  const claim = parseDemoClaimCookie(cookieStore.get(demoClaimCookieName)?.value);
  if (!admin || !claim) {
    return null;
  }

  const { data: proof } = await admin
    .from("demo_restaurant_claims")
    .select("restaurant_id, expires_at, claimed_at")
    .eq("restaurant_id", claim.restaurantId)
    .eq("claim_token_hash", hashDemoClaimToken(claim.token))
    .maybeSingle();

  if (!proof || proof.claimed_at || new Date(String(proof.expires_at)).getTime() <= Date.now()) {
    return null;
  }

  const { data: restaurant } = await admin
    .from("restaurants")
    .select("id, name, slug, country_code, owner_phone")
    .eq("id", claim.restaurantId)
    .eq("is_demo", true)
    .maybeSingle();

  if (!restaurant) {
    return null;
  }

  return {
    id: String(restaurant.id),
    name: String(restaurant.name),
    slug: String(restaurant.slug),
    countryCode: isCountryCode(restaurant.country_code) ? restaurant.country_code : "AE",
    claimToken: claim.token,
    ownerPhone: restaurant.owner_phone ? String(restaurant.owner_phone) : null
  };
}

export type StoreSlugCheck =
  | { status: "invalid"; error: string }
  | { status: "available"; slug: string }
  | { status: "taken"; slug: string; suggestion: string | null };

// Is this store link free for the demo being claimed? When it's taken,
// suggests the first free "<slug>-2" … "<slug>-9" so the owner can take it
// in one tap. Read-only; the claim RPC and the unique constraint still decide.
export async function checkStoreSlug(raw: string, demoId: string): Promise<StoreSlugCheck> {
  const slug = normalizeStoreSlug(raw);
  const error = storeSlugError(slug);
  if (error) {
    return { status: "invalid", error };
  }
  const admin = getSupabaseAdmin();
  if (!admin) {
    return { status: "available", slug };
  }

  const candidates = [slug, ...storeSlugAlternatives(slug)];
  const { data } = await admin
    .from("restaurants")
    .select("id, slug")
    .in("slug", candidates)
    .neq("id", demoId);
  const taken = new Set((data ?? []).map((row) => String(row.slug)));
  if (!taken.has(slug)) {
    return { status: "available", slug };
  }
  const suggestion = candidates.find((candidate) => !taken.has(candidate));
  return { status: "taken", slug, suggestion: suggestion ?? null };
}

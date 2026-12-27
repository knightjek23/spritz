// What RevenueCat says a customer has right now. Server only.
//
// Shared by POST /api/purchases/sync (right after a purchase or restore) and
// the RevenueCat webhook, which asks before taking Pro away: on Google Play
// monthly and annual are separate products, so an old monthly plan can
// expire while the same person has a paid annual plan.
//
// Auth: REVENUECAT_SECRET_API_KEY (v1 secret key, never the public SDK keys).

import type { ProSource } from "@/lib/billing/entitlement";

const PRO_ENTITLEMENT = "pro";
const LIFETIME_PRODUCT = "spritz_pro_lifetime";

interface RcEntitlement {
  expires_date: string | null;
  product_identifier: string;
}
interface RcSubscriber {
  entitlements?: Record<string, RcEntitlement>;
  subscriptions?: Record<string, { store?: string; expires_date?: string | null }>;
  non_subscriptions?: Record<string, Array<{ store?: string }>>;
}

export type ProLookup =
  | { status: "ok"; active: boolean; source: ProSource; lifetime: boolean }
  /** No key, or RevenueCat refused it. Retrying will not help. */
  | { status: "not_configured" }
  /** Network trouble, rate limit or a RevenueCat outage. Worth retrying. */
  | { status: "unavailable" };

export async function lookupPro(clerkUserId: string): Promise<ProLookup> {
  const key = process.env.REVENUECAT_SECRET_API_KEY;
  if (!key) return { status: "not_configured" };

  let res: Response;
  try {
    res = await fetch(
      `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(clerkUserId)}`,
      { headers: { Authorization: `Bearer ${key}` }, cache: "no-store" },
    );
  } catch {
    return { status: "unavailable" };
  }
  if (res.status === 401 || res.status === 403) return { status: "not_configured" };
  if (!res.ok) return { status: "unavailable" };

  const data = (await res.json().catch(() => null)) as { subscriber?: RcSubscriber } | null;
  if (!data) return { status: "unavailable" };
  const sub = data.subscriber ?? {};
  const ent = sub.entitlements?.[PRO_ENTITLEMENT];
  const active = Boolean(ent && (ent.expires_date === null || new Date(ent.expires_date) > new Date()));

  // Which store granted it: look the product up in subscriptions, then in
  // non-subscriptions (lifetime lives there).
  const product = ent?.product_identifier ?? "";
  const store =
    sub.subscriptions?.[product]?.store ??
    sub.non_subscriptions?.[product]?.[0]?.store ??
    "APP_STORE";
  return {
    status: "ok",
    active,
    source: store.toUpperCase() === "PLAY_STORE" ? "play" : "apple",
    lifetime: product === LIFETIME_PRODUCT,
  };
}

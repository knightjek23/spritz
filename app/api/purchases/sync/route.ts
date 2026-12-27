// POST /api/purchases/sync
//
// Called by the native app right after a store purchase or a restore
// (lib/native/purchases.ts). Reads the signed-in user's subscriber record
// from RevenueCat's REST API and writes users.plan / is_lifetime /
// pro_source now, instead of waiting for the webhook. The webhook still
// runs and stays authoritative over time; this just removes the "I paid
// and nothing happened" seconds. Idempotent: it sets state, never toggles.
//
// Auth: the Clerk session. RevenueCat: REVENUECAT_SECRET_API_KEY (v1 secret
// key, server-only; never the public SDK keys).

import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { grantPro, revokePro } from "@/lib/billing/entitlement";
import { lookupPro } from "@/lib/billing/revenuecat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const { userId } = auth();
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const pro = await lookupPro(userId);
  if (pro.status === "not_configured") {
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }
  if (pro.status === "unavailable") {
    return NextResponse.json({ error: "revenuecat_unavailable" }, { status: 502 });
  }

  if (pro.active) {
    await grantPro(userId, pro.source, { lifetime: pro.lifetime });
    return NextResponse.json({ plan: "pro", source: pro.source, lifetime: pro.lifetime });
  }
  // Not active in RevenueCat: only revoke a store-sourced Pro (a Stripe
  // subscriber restoring on a fresh phone must stay Pro).
  await revokePro(userId, pro.source);
  return NextResponse.json({ plan: "free" });
}

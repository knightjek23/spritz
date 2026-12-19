// GET /api/trial → { used, endsAt, daysLeft, pro, hasShelf }
//
// `pro` is the account's real plan (Supabase users.plan via isProUser, the
// source of truth; Clerk metadata is missing on comped accounts), so the
// trial pitch can stand down for members.
//
// Read by the Pro gates (components/trial-cta.tsx) so they offer the free
// week only to people who have not had one. Signed-out callers get
// { used: false }: the offer is real for them and the store enforces
// intro-offer eligibility again at purchase time anyway.
//
// `hasShelf` (D47): the account already has at least one shelf item, so a
// new device or reinstall keeps the legacy paywall rules instead of being
// treated as a brand-new person.

import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { trialStateForClerkUser } from "@/lib/trial";
import { isProUser } from "@/lib/entitlement";
import { ensureAppUser } from "@/lib/users";
import { createAdminClient } from "@/lib/supabase/admin";

async function accountHasShelf(clerkUserId: string): Promise<boolean> {
  const user = await ensureAppUser(clerkUserId);
  if (!user) return false;
  const { count } = await createAdminClient()
    .from("collection_items")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id);
  return (count ?? 0) > 0;
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const { userId } = auth();
  if (!userId) return NextResponse.json({ used: false, endsAt: null, daysLeft: null, pro: false, hasShelf: false });
  const [s, pro, hasShelf] = await Promise.all([
    trialStateForClerkUser(userId),
    isProUser(),
    accountHasShelf(userId).catch(() => false),
  ]);
  return NextResponse.json({ used: s.used, endsAt: s.endsAt, daysLeft: s.daysLeft, pro, hasShelf });
}

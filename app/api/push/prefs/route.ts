// GET   /api/push/prefs             -> { prefs: { checkin, recap, picks, account } }
// PATCH /api/push/prefs { key, on } -> { prefs }
//
// Per-category notification switches (D40, lib/push-prefs.ts). The Account
// rows and the check-in offer write here; the hourly and daily jobs read
// users.push_prefs. Missing keys mean the default, so GET always returns
// all four.

import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureAppUser } from "@/lib/users";
import { PUSH_PREF_KEYS, resolvePrefs, type PushPrefKey } from "@/lib/push-prefs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function load(clerkUserId: string) {
  const appUser = await ensureAppUser(clerkUserId);
  if (!appUser) return null;
  const { data } = await createAdminClient()
    .from("users")
    .select("id, push_prefs")
    .eq("id", appUser.id)
    .maybeSingle();
  return data;
}

export async function GET() {
  const { userId } = auth();
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const row = await load(userId);
  return NextResponse.json({ prefs: resolvePrefs(row?.push_prefs) });
}

export async function PATCH(req: Request) {
  const { userId } = auth();
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { key?: unknown; on?: unknown } | null;
  const key = PUSH_PREF_KEYS.find((k) => k === body?.key) as PushPrefKey | undefined;
  if (!key || typeof body?.on !== "boolean") {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }

  const row = await load(userId);
  if (!row) return NextResponse.json({ error: "no user" }, { status: 500 });

  const stored = (row.push_prefs && typeof row.push_prefs === "object" ? row.push_prefs : {}) as Record<
    string,
    boolean
  >;
  const next = { ...stored, [key]: body.on };
  const { error } = await createAdminClient().from("users").update({ push_prefs: next }).eq("id", row.id);
  if (error) {
    console.error("[push/prefs] update failed", error.message);
    return NextResponse.json({ error: "store failed" }, { status: 500 });
  }
  return NextResponse.json({ prefs: resolvePrefs(next) });
}

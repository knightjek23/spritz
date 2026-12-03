// POST /api/push/heartbeat { tz }
//
// The app says "I'm open, and this is my time zone" (D40). Called by
// NativeAuthBridge on launch and on resume, at most once every 30 minutes
// per device (lib/push.ts). Two things depend on it:
//   - users.timezone: the hourly job sends at 8am *local*
//   - users.last_active_at: day-1 match ("hasn't come back") and win-back
//     ("inactive 7+ days")
// A zone Intl does not accept is stored as null (the job then uses Pacific).

import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureAppUser } from "@/lib/users";
import { safeZone } from "@/lib/push-schedule";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { userId } = auth();
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { tz?: unknown } | null;
  const raw = typeof body?.tz === "string" && body.tz.length <= 64 ? body.tz : null;
  // safeZone() returns its input only when Intl accepts it.
  const timezone = raw && safeZone(raw) === raw ? raw : null;

  const appUser = await ensureAppUser(userId);
  if (!appUser) return NextResponse.json({ ok: false });

  const update: { last_active_at: string; timezone?: string } = {
    last_active_at: new Date().toISOString(),
  };
  if (timezone) update.timezone = timezone;
  const { error } = await createAdminClient().from("users").update(update).eq("id", appUser.id);
  if (error) {
    console.error("[push/heartbeat] update failed", error.message);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

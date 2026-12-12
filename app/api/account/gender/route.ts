// GET  /api/account/gender                 -> { gender, asked }
// POST /api/account/gender { gender }      -> { gender, asked: true }
//
// Gender on the account (D46, migration 0054). `gender` is "male",
// "female", "other" or null. Null means "Prefer not to say" (or the sheet
// was closed): nothing is stored as the answer, but the question is marked
// as asked so it never comes back. Signed-in only.
//
// A failed read is a 500, never { asked: false }: the one-time sheet opens
// on asked === false, and it must not open because a lookup failed.

import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureAppUser } from "@/lib/users";
import { isUserGender, type UserGenderState } from "@/lib/user-gender-shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const { userId } = auth();
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const appUser = await ensureAppUser(userId);
  if (!appUser) return NextResponse.json({ error: "no user" }, { status: 500 });

  const { data, error } = await createAdminClient()
    .from("users")
    .select("gender, gender_asked_at")
    .eq("id", appUser.id)
    .maybeSingle();
  if (error || !data) {
    console.error("[account/gender] read failed", error?.message ?? "no row");
    return NextResponse.json({ error: "read failed" }, { status: 500 });
  }
  const body: UserGenderState = {
    gender: isUserGender(data.gender) ? data.gender : null,
    asked: data.gender_asked_at !== null,
  };
  return NextResponse.json(body);
}

export async function POST(req: Request) {
  const { userId } = auth();
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { gender?: unknown } | null;
  if (!body || !("gender" in body) || !(body.gender === null || isUserGender(body.gender))) {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  const gender = body.gender;

  const appUser = await ensureAppUser(userId);
  if (!appUser) return NextResponse.json({ error: "no user" }, { status: 500 });

  const { error } = await createAdminClient()
    .from("users")
    .update({ gender, gender_asked_at: new Date().toISOString() })
    .eq("id", appUser.id);
  if (error) {
    console.error("[account/gender] update failed", error.message);
    return NextResponse.json({ error: "store failed" }, { status: 500 });
  }
  const saved: UserGenderState = { gender, asked: true };
  return NextResponse.json(saved);
}

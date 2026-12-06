// PUT /api/collection/top5    body: { ids: string[] }
//
// Replaces the signed-in user's Top 5 with the given collection item ids,
// in order (first = #1). Zero to five ids; an empty array clears it. Every
// id must be one of the user's own `own` rows.
//
// The whole order is written by one Postgres function (set_collection_top5,
// migration 0050) in a single transaction, so a Top 5 can never be left
// half-saved, and a bad id changes nothing.
//
// Auth: /api/collection(.*) is protected in middleware.ts.

import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@clerk/nextjs/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureAppUser } from "@/lib/users";

export const runtime = "nodejs";

const Body = z.object({
  ids: z
    .array(z.string().uuid())
    .max(5)
    .refine((ids) => new Set(ids).size === ids.length, "duplicate ids"),
});

export async function PUT(req: Request) {
  const { userId } = auth();
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  const user = await ensureAppUser(userId);
  if (!user) return NextResponse.json({ error: "user_provision_failed" }, { status: 500 });

  const { error } = await createAdminClient().rpc("set_collection_top5", {
    p_user_id: user.id,
    p_ids: parsed.data.ids,
  });
  if (error) {
    // Raised by the function when an id is not one of this user's owned rows.
    if (error.message.includes("top5_not_owned")) {
      return NextResponse.json({ error: "not_owned" }, { status: 400 });
    }
    console.warn("[top5] save failed (migration 0050 applied?):", error.message);
    return NextResponse.json({ error: "save_failed" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, ids: parsed.data.ids });
}

// Gender on the account (D46), server side: read the signed-in person's
// answer so the list components can open on their side.
//
// React cache(): Home and Library render several lists in one request and
// each asks for the side; this makes it one query per request. Signed-out
// requests return null without touching the database.
//
// Never throws. If the lookup fails (or migration 0054 has not been applied
// yet, so the columns do not exist) the answer is null and every list
// behaves exactly as it did before this feature.

import { cache } from "react";
import { auth } from "@clerk/nextjs/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUserGender, sideFor, type UserGenderState } from "@/lib/user-gender-shared";

export const getUserGender = cache(async (): Promise<UserGenderState | null> => {
  try {
    const { userId } = auth();
    if (!userId) return null;
    const { data, error } = await createAdminClient()
      .from("users")
      .select("gender, gender_asked_at")
      .eq("clerk_user_id", userId)
      .maybeSingle();
    if (error || !data) return null;
    return {
      gender: isUserGender(data.gender) ? data.gender : null,
      asked: data.gender_asked_at !== null,
    };
  } catch {
    return null;
  }
});

/** The side of a Men / Women list to open first, or null for the default. */
export async function preferredSide(): Promise<"men" | "women" | null> {
  return sideFor((await getUserGender())?.gender);
}

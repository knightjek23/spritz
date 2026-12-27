import "server-only";

// Ending the Clerk session held by the browser sheet that native sign-in
// runs in. Used by /native-auth/start (one left from last time) and
// /native-auth/complete (the one just used).

import { clerkClient } from "@clerk/nextjs/server";
import type { NextRequest, NextResponse } from "next/server";

/** Best effort: a session that is already gone is the goal, not an error. */
export async function endBrowserSession(sessionId: string): Promise<void> {
  try {
    const client = typeof clerkClient === "function" ? clerkClient() : clerkClient;
    await client.sessions.revokeSession(sessionId);
  } catch (err) {
    console.warn("[native-auth] couldn't end the sheet's session:", err instanceof Error ? err.message : err);
  }
}

/**
 * Drop the short-lived session token too. It stays valid for up to a minute
 * after the session ends, long enough for the next page to be rendered as
 * signed in. Clerk's other cookies are its own to update.
 */
export function clearSessionCookies(req: NextRequest, res: NextResponse): void {
  for (const { name } of req.cookies.getAll()) {
    if (name === "__session" || name.startsWith("__session_")) {
      res.cookies.set(name, "", { path: "/", maxAge: 0 });
    }
  }
}

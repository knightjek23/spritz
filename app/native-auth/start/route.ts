// GET /native-auth/start?strategy=oauth_google&nonce=<hex>
//
// Step 2 of the native OAuth round trip (lib/native-auth.ts has the map).
// Runs in the SYSTEM BROWSER, opened by the shell. Its only jobs are to
// pin the nonce to this browser session in an httpOnly cookie and to hand
// off to the client page that starts Clerk's redirect flow.
//
// The nonce goes in a cookie rather than riding the OAuth round trip in a
// query string because Clerk's callback rewrites the URL on the way back
// and a query param would not survive a sign-in-to-sign-up transfer.

import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { clearSessionCookies, endBrowserSession } from "@/lib/native-auth-session";
import {
  COOKIE_MAX_AGE_SECONDS,
  NONCE_COOKIE,
  NONCE_COOKIE_PATH,
  NONCE_PATTERN,
  PENDING_COOKIE,
} from "@/lib/native-auth-cookie";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_STRATEGIES = new Set(["oauth_google", "oauth_apple"]);

export async function GET(req: NextRequest) {
  const strategy = req.nextUrl.searchParams.get("strategy") ?? "";
  const nonce = req.nextUrl.searchParams.get("nonce") ?? "";

  if (!ALLOWED_STRATEGIES.has(strategy) || !NONCE_PATTERN.test(nonce)) {
    return new NextResponse("Bad native auth request.", { status: 400 });
  }

  // A session already in this browser is left over from an earlier sign-in
  // (see native-auth-go.tsx). End it here, on the server, before Clerk's
  // script loads. Signing out inside /go and starting Google straight after
  // replaced Clerk's client cookie while the Google attempt was being
  // created, so Google's reply came back to a client that didn't own it:
  // a page of raw JSON, "Unauthorized request" (seen 2026-12-27).
  const { sessionId } = auth();
  if (sessionId) await endBrowserSession(sessionId);

  const next = new URL("/native-auth/go", req.nextUrl.origin);
  next.searchParams.set("strategy", strategy);

  const res = NextResponse.redirect(next, 302);
  if (sessionId) clearSessionCookies(req, res);
  // Five minutes is generous for a Google account chooser and tight enough
  // that a stale cookie cannot be picked up by a later, unrelated flow.
  res.cookies.set(NONCE_COOKIE, nonce, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: NONCE_COOKIE_PATH,
    maxAge: COOKIE_MAX_AGE_SECONDS,
  });
  res.cookies.set(PENDING_COOKIE, "1", {
    httpOnly: false,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_MAX_AGE_SECONDS,
  });
  return res;
}

// Signed one-click unsubscribe links. SERVER ONLY.
//
// The link carries the user id and an HMAC of it, so it works without
// signing in (people unsubscribe from their mail app, not from Spritz) and
// cannot be forged to unsubscribe someone else. Secret: EMAIL_UNSUBSCRIBE_
// SECRET, falling back to CRON_SECRET so there is one fewer thing to set.

import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

function secret(): string {
  const s = process.env.EMAIL_UNSUBSCRIBE_SECRET || process.env.CRON_SECRET;
  if (!s) throw new Error("EMAIL_UNSUBSCRIBE_SECRET (or CRON_SECRET) is not set");
  return s;
}

export function unsubscribeToken(userId: string): string {
  return createHmac("sha256", secret()).update(`unsub:${userId}`).digest("base64url");
}

export function verifyUnsubscribe(userId: string, token: string): boolean {
  try {
    const a = Buffer.from(unsubscribeToken(userId));
    const b = Buffer.from(token);
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function unsubscribeUrl(userId: string): string {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "https://spritzofficial.app";
  const u = new URL("/api/email/unsubscribe", base);
  u.searchParams.set("u", userId);
  u.searchParams.set("t", unsubscribeToken(userId));
  return u.toString();
}

// Send one email through Resend's HTTP API. SERVER ONLY.
//
// No SDK: one fetch call, so there is nothing to install. Every email
// carries List-Unsubscribe + List-Unsubscribe-Post (RFC 8058), which Gmail
// and Yahoo require for one-click unsubscribe, and an Idempotency-Key so a
// retried request can never deliver twice.
//
// Env:
//   RESEND_API_KEY   required to send; without it every send is skipped
//   EMAIL_FROM       e.g. "Josh from Spritz <josh.knight@spritzofficial.online>"
//   EMAIL_REPLY_TO   optional; defaults to the From address

import "server-only";
import { unsubscribeUrl } from "./unsubscribe";

export const DEFAULT_FROM = "Josh from Spritz <josh.knight@spritzofficial.online>";

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

export interface OutgoingEmail {
  userId: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Stable per (user, campaign, dedupe key): Resend drops repeats. */
  idempotencyKey: string;
  campaign: string;
}

export async function sendEmail(msg: OutgoingEmail): Promise<{ id: string }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY is not set");
  const from = process.env.EMAIL_FROM || DEFAULT_FROM;
  const unsub = unsubscribeUrl(msg.userId);

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "Idempotency-Key": msg.idempotencyKey.slice(0, 256),
    },
    body: JSON.stringify({
      from,
      to: [msg.to],
      reply_to: process.env.EMAIL_REPLY_TO || undefined,
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
      headers: {
        "List-Unsubscribe": `<${unsub}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
      tags: [{ name: "campaign", value: msg.campaign }],
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!res.ok || !body.id) {
    throw new Error(`resend ${res.status}: ${body.message ?? "unknown error"}`);
  }
  return { id: body.id };
}

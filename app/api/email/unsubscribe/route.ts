// /api/email/unsubscribe?u=<user id>&t=<hmac>
//
// GET  -> a small confirm page with one button. Not an unsubscribe by
//         itself: mail security scanners open every link in a message, and
//         a GET that unsubscribed would quietly opt people out.
// POST -> unsubscribes. This is what the button posts, and what Gmail and
//         Yahoo's own "Unsubscribe" button sends (RFC 8058 one-click, via
//         the List-Unsubscribe-Post header in lib/email/send.ts).
//
// Sets users.email_unsubscribed_at, which stops the optional lifecycle
// emails. Trial notices about a charge still go out (lib/email/lifecycle).
// No sign-in needed; the HMAC proves the link came from us for this user.

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyUnsubscribe } from "@/lib/email/unsubscribe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function page(title: string, body: string, form?: { action: string }): NextResponse {
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
<body style="margin:0;background:#F4EFE6;font-family:Helvetica,Arial,sans-serif;color:#1A1A1A;">
<div style="max-width:420px;margin:0 auto;padding:64px 24px;">
<div style="font-family:Georgia,serif;font-size:28px;color:#1F3F2E;margin-bottom:32px;">spritz</div>
<h1 style="font-family:Georgia,serif;font-weight:400;font-size:30px;line-height:1.1;margin:0 0 16px;">${title}</h1>
<p style="font-size:16px;line-height:1.6;color:#6B6960;margin:0 0 24px;">${body}</p>
${form ? `<form method="post" action="${form.action}"><button type="submit" style="background:#1F3F2E;color:#F4EFE6;border:0;padding:14px 28px;font-size:16px;font-weight:600;cursor:pointer;">Unsubscribe</button></form>` : ""}
</div></body></html>`;
  return new NextResponse(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" },
  });
}

function params(req: Request): { u: string; t: string } {
  const sp = new URL(req.url).searchParams;
  return { u: sp.get("u") ?? "", t: sp.get("t") ?? "" };
}

export async function GET(req: Request) {
  const { u, t } = params(req);
  if (!u || !verifyUnsubscribe(u, t)) {
    return page(
      "Link not valid",
      "This unsubscribe link is incomplete. Reply to any Spritz email and we'll take you off the list.",
    );
  }
  const action = `/api/email/unsubscribe?u=${encodeURIComponent(u)}&t=${encodeURIComponent(t)}`;
  return page(
    "Unsubscribe from Spritz emails?",
    "You'll stop getting tips and updates. If you start a Pro trial we'll still email you about the charge, since that's about your account.",
    { action },
  );
}

export async function POST(req: Request) {
  const { u, t } = params(req);
  if (!u || !verifyUnsubscribe(u, t)) {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  const supabase = createAdminClient();
  const { error } = await supabase
    .from("users")
    .update({ email_unsubscribed_at: new Date().toISOString() })
    .eq("id", u)
    .is("email_unsubscribed_at", null);
  if (error) console.warn("[email/unsubscribe] update failed:", error.message);
  // Mail clients doing one-click don't render a body; browsers get a page.
  const accept = req.headers.get("accept") ?? "";
  if (!accept.includes("text/html")) return new NextResponse(null, { status: 200 });
  return page(
    "You're unsubscribed",
    "You won't get any more tips or updates from Spritz. You can still use the app exactly as before.",
  );
}

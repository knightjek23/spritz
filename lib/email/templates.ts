// Lifecycle email templates. SERVER ONLY. Copy lives here, in one place.
//
// Spritz's look in email-safe HTML: cream canvas, emerald wordmark, a
// Playfair-style serif headline (Georgia, since mail apps can't load web
// fonts), Roboto-style sans body (Helvetica/Arial), slate secondary text,
// square emerald button (no radius), 24px padding. Table layout and
// inline styles only, because Outlook and Gmail strip most CSS. Every
// email also has a plain-text version.
//
// Every email has one job and one button. Links carry utm_* so clicks
// show up in PostHog against the campaign (opens are unreliable: Apple
// Mail Privacy Protection fakes them).

import "server-only";

const CREAM = "#F4EFE6";
const INK = "#1A1A1A";
const EMERALD = "#1F3F2E";
const SLATE = "#6B6960";
const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "Helvetica, Arial, sans-serif";

export type Campaign =
  | "welcome"
  | "shelf_nudge"
  | "trial_started"
  | "trial_midpoint"
  | "trial_ending";

export interface Rendered {
  subject: string;
  html: string;
  text: string;
}

export interface TemplateCtx {
  appUrl: string;
  unsubscribeUrl: string;
  /** CAN-SPAM requires a postal address in commercial email. */
  postalAddress: string | null;
}

function link(ctx: TemplateCtx, path: string, campaign: Campaign): string {
  const u = new URL(path, ctx.appUrl);
  u.searchParams.set("utm_source", "email");
  u.searchParams.set("utm_medium", "lifecycle");
  u.searchParams.set("utm_campaign", campaign);
  return u.toString();
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

interface Block {
  /** Hidden preview line most mail apps show after the subject. */
  preheader: string;
  headline: string;
  /** Paragraphs of plain text (escaped). */
  paragraphs: string[];
  /** Optional short list shown as rows. */
  list?: Array<{ title: string; body: string }>;
  cta: { label: string; href: string };
  /** One quiet line under the button. */
  after?: string;
}

function layout(ctx: TemplateCtx, b: Block, signOff = true): { html: string; text: string } {
  const p = (t: string) =>
    `<p style="margin:0 0 16px;font-family:${SANS};font-size:16px;line-height:1.6;color:${INK};">${esc(t)}</p>`;
  const list = b.list
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">${b.list
        .map(
          (r) => `<tr><td style="padding:12px 0;border-top:1px solid #E2DBCD;">
  <div style="font-family:${SERIF};font-size:18px;line-height:1.3;color:${INK};">${esc(r.title)}</div>
  <div style="font-family:${SANS};font-size:14px;line-height:1.5;color:${SLATE};margin-top:4px;">${esc(r.body)}</div>
</td></tr>`,
        )
        .join("")}</table>`
    : "";
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(b.headline)}</title></head>
<body style="margin:0;padding:0;background:${CREAM};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(b.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${CREAM};">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;">
<tr><td style="padding:0 8px 32px;font-family:${SERIF};font-size:28px;line-height:1;color:${EMERALD};">spritz</td></tr>
<tr><td style="padding:0 8px;">
<h1 style="margin:0 0 16px;font-family:${SERIF};font-weight:400;font-size:30px;line-height:1.1;color:${INK};">${esc(b.headline)}</h1>
${b.paragraphs.map(p).join("\n")}
${list}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 16px;"><tr>
<td style="background:${EMERALD};">
<a href="${esc(b.cta.href)}" style="display:inline-block;padding:14px 28px;font-family:${SANS};font-size:16px;font-weight:600;letter-spacing:.02em;color:${CREAM};text-decoration:none;">${esc(b.cta.label)}</a>
</td></tr></table>
${b.after ? `<p style="margin:0 0 24px;font-family:${SANS};font-size:14px;line-height:1.6;color:${SLATE};">${esc(b.after)}</p>` : ""}
${signOff ? `<p style="margin:24px 0 0;font-family:${SANS};font-size:16px;line-height:1.6;color:${INK};">Josh<br><span style="color:${SLATE};font-size:14px;">Founder, Spritz. Just reply if you have a question.</span></p>` : ""}
</td></tr>
<tr><td style="padding:40px 8px 0;font-family:${SANS};font-size:12px;line-height:1.6;color:${SLATE};">
You're getting this because you have a Spritz account.
<a href="${esc(ctx.unsubscribeUrl)}" style="color:${EMERALD};text-decoration:underline;">Unsubscribe</a>${ctx.postalAddress ? `<br>${esc(ctx.postalAddress)}` : ""}
</td></tr>
</table></td></tr></table>
</body></html>`;

  const text = [
    b.headline,
    "",
    ...b.paragraphs.flatMap((t) => [t, ""]),
    ...(b.list ?? []).flatMap((r) => [`- ${r.title}: ${r.body}`]),
    ...(b.list ? [""] : []),
    `${b.cta.label}: ${b.cta.href}`,
    ...(b.after ? ["", b.after] : []),
    ...(signOff ? ["", "Josh", "Founder, Spritz. Just reply if you have a question."] : []),
    "",
    "---",
    `You're getting this because you have a Spritz account. Unsubscribe: ${ctx.unsubscribeUrl}`,
    ...(ctx.postalAddress ? [ctx.postalAddress] : []),
  ].join("\n");

  return { html, text };
}

// ---------------------------------------------------------------- emails

export function welcomeEmail(ctx: TemplateCtx): Rendered {
  const subject = "Welcome to Spritz. Start with your shelf.";
  return {
    subject,
    ...layout(ctx, {
      preheader: "Add the bottles you own and Spritz starts working for you.",
      headline: "Welcome to Spritz",
      paragraphs: [
        "Thanks for signing up. I built Spritz to make it easy to know what you own, what you're wearing, and what to try next.",
        "It works best once it knows your collection. Add the bottles you already have and Spritz starts finding matches, cheaper alternatives and new picks built from your taste.",
      ],
      cta: { label: "Add your first bottle", href: link(ctx, "/collection?add=1", "welcome") },
      after: "Takes about ten seconds. Search any fragrance by name and tap to add it.",
    }),
  };
}

export function shelfNudgeEmail(ctx: TemplateCtx): Rendered {
  const subject = "No bottle handy? Add it from the library";
  return {
    subject,
    ...layout(ctx, {
      preheader: "Search any fragrance you own and add it in two taps.",
      headline: "Your shelf is still empty",
      paragraphs: [
        "You don't need the bottle in front of you. Search any fragrance you own, or one you love, and add it to your shelf in two taps.",
        "Three bottles is enough for Spritz to start building picks around your taste.",
      ],
      cta: { label: "Add a bottle", href: link(ctx, "/collection?add=1", "shelf_nudge") },
    }),
  };
}

export interface TrialInfo {
  /** Trial end, already formatted in the person's time zone, e.g. "Friday, December 12". */
  endsOn: string;
  /** "apple" | "play" | "stripe" | null */
  source: string | null;
}

function priceLine(t: TrialInfo): string {
  return t.source === "stripe" || t.source === null
    ? "your Pro subscription ($4.99 a month)"
    : "your monthly Pro subscription, at the price you saw when you started the trial,";
}

function cancelLine(t: TrialInfo, ctx: TemplateCtx): string {
  if (t.source === "apple") {
    return "To cancel, open Settings on your iPhone, tap your name, then Subscriptions, then Spritz. Or go to apps.apple.com/account/subscriptions.";
  }
  if (t.source === "play") {
    return "To cancel, open the Google Play Store, tap your profile, then Payments & subscriptions, then Subscriptions.";
  }
  return `To cancel, go to Settings in Spritz (${new URL("/account", ctx.appUrl).host}/account) and manage your plan.`;
}

export function trialStartedEmail(ctx: TemplateCtx, t: TrialInfo): Rendered {
  return {
    subject: "Your Spritz Pro trial is on",
    ...layout(ctx, {
      preheader: `Everything in Pro is unlocked until ${t.endsOn}.`,
      headline: "Pro is unlocked",
      paragraphs: [
        `Your free trial runs until ${t.endsOn}. Here's what's open to you now:`,
      ],
      list: [
        { title: "Your match", body: "How well any fragrance fits your taste, and why." },
        { title: "Cost-effective options", body: "Bottles with the same scent profile for less money." },
        { title: "Layer it", body: "What to wear with each bottle you already own." },
        { title: "The perfumer behind it", body: "Who made it, and everything else they've made." },
      ],
      cta: { label: "Explore Pro", href: link(ctx, "/library", "trial_started") },
      after: `If you keep Pro, ${priceLine(t)} starts on ${t.endsOn}. Cancel any time before then and you won't be charged. ${cancelLine(t, ctx)} I'll send one reminder two days before it ends.`,
    }),
  };
}

export function trialMidpointEmail(ctx: TemplateCtx, t: TrialInfo, shelfCount: number): Rendered {
  if (shelfCount === 0) {
    return {
      subject: "Your Pro picks need one thing from you",
      ...layout(ctx, {
        preheader: "Add a few bottles and Pro starts matching around them.",
        headline: "Give Pro something to work with",
        paragraphs: [
          "Most of Pro builds on your shelf: your matches, what to layer, cheaper bottles that smell like the ones you love. Right now your shelf is empty, so Pro has nothing to go on.",
          `Add two or three bottles you own and you'll see the difference straight away. Your trial runs until ${t.endsOn}.`,
        ],
        cta: { label: "Add your bottles", href: link(ctx, "/collection?add=1", "trial_midpoint") },
      }),
    };
  }
  return {
    subject: "Three things to try before your trial ends",
    ...layout(ctx, {
      preheader: "Your match, cheaper alternatives and what to layer.",
      headline: "Get the most out of Pro",
      paragraphs: [
        `You've got ${shelfCount} bottle${shelfCount === 1 ? "" : "s"} on your shelf, which is plenty for Pro to work with. Open any fragrance and look for these:`,
      ],
      list: [
        { title: "Your match", body: "A score for how well it fits what you already wear." },
        { title: "Cost-effective options", body: "Up to five bottles with the same scent profile, for less." },
        { title: "Layer it", body: "Which of your own bottles to pair it with." },
      ],
      cta: { label: "Open your shelf", href: link(ctx, "/collection", "trial_midpoint") },
      after: `Your trial runs until ${t.endsOn}.`,
    }),
  };
}

export function trialEndingEmail(ctx: TemplateCtx, t: TrialInfo, weekday: string): Rendered {
  return {
    subject: `Your Pro trial ends ${weekday}`,
    ...layout(ctx, {
      preheader: `Keep Pro or cancel before ${t.endsOn}, your choice.`,
      headline: `Your trial ends ${weekday}`,
      paragraphs: [
        `Just a heads-up, as promised: your free Pro trial ends on ${t.endsOn}.`,
        `If you'd like to keep Pro, there's nothing to do. ${capitalize(priceLine(t))} starts that day.`,
        `If not, cancel before then and you won't be charged. ${cancelLine(t, ctx)}`,
      ],
      cta: { label: "Keep exploring", href: link(ctx, "/", "trial_ending") },
      after: "Either way, your shelf and wear log stay yours.",
    }),
  };
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

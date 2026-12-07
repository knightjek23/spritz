// Lifecycle email runner. SERVER ONLY. Called every hour by the push cron
// (app/api/cron/push-hourly), same cadence as the push campaigns.
//
// The five emails and when each is due (all times are the server's view
// of the user's own clock where it matters):
//
//   welcome         signed up in the last 3 days, never sent
//   shelf_nudge     signed up 20h-4 days ago, shelf still empty, welcome
//                   already sent at least 12h ago
//   trial_started   a trial that started in the last 2 days
//   trial_midpoint  trial at least 2 days old with more than 3 days left
//                   (branches: empty shelf -> "add bottles", else "try
//                   these three things")
//   trial_ending    trial ends in 2.5 days or less (the reminder the
//                   pricing page and trial-started email promise)
//
// Rules:
//   - one email per person per run, most important first: trial_ending,
//     trial_started, welcome, trial_midpoint, shelf_nudge
//   - optional emails (welcome, shelf_nudge, trial_midpoint) skip anyone
//     unsubscribed, any email in the last 20h, and the person's night
//     (sent 8am-9pm in their time zone; the zone comes from the app's
//     heartbeat, Pacific when unknown). Trial notices about a charge go
//     regardless of unsubscribe, and trial_ending ignores quiet hours
//     so it is never late
//   - a trial converting or being cancelled clears users.trial_ends_at
//     (webhooks), which stops every trial email at once
//   - every send is claimed in email_sends first (unique per user +
//     campaign + dedupe key), so re-runs and overlapping runs never send
//     twice. A transient Resend error releases the claim to retry next
//     hour; a permanent one (bad address) is recorded and not retried
//
// ?dry=1 on the cron reports who would get what and sends nothing.

import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailConfigured, sendEmail } from "./send";
import { unsubscribeUrl } from "./unsubscribe";
import {
  shelfNudgeEmail,
  trialEndingEmail,
  trialMidpointEmail,
  trialStartedEmail,
  welcomeEmail,
  type Campaign,
  type Rendered,
  type TemplateCtx,
  type TrialInfo,
} from "./templates";

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const DEFAULT_TZ = "America/Los_Angeles";
const OPTIONAL: Campaign[] = ["welcome", "shelf_nudge", "trial_midpoint"];

export interface EmailRunResult {
  configured: boolean;
  considered: number;
  planned: Record<Campaign, number>;
  sent: number;
  failed: number;
  skipped: string[];
  details: string[];
}

interface Person {
  id: string;
  email: string | null;
  created_at: string;
  trial_ends_at: string | null;
  trial_used_at: string | null;
  timezone: string | null;
  pro_source: string | null;
  email_unsubscribed_at: string | null;
}

function localHour(tz: string, at: Date): number {
  try {
    const h = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(at);
    return Number(h);
  } catch {
    return localHour(DEFAULT_TZ, at);
  }
}

function formatDay(iso: string, tz: string, opts: Intl.DateTimeFormatOptions): string {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: tz, ...opts }).format(new Date(iso));
  } catch {
    return new Intl.DateTimeFormat("en-US", { timeZone: DEFAULT_TZ, ...opts }).format(new Date(iso));
  }
}

export async function runEmailLifecycle(
  opts: { onlyUserId?: string; dryRun?: boolean; now?: Date } = {},
): Promise<EmailRunResult> {
  const now = opts.now ?? new Date();
  const nowMs = now.getTime();
  const result: EmailRunResult = {
    configured: emailConfigured(),
    considered: 0,
    planned: { welcome: 0, shelf_nudge: 0, trial_started: 0, trial_midpoint: 0, trial_ending: 0 },
    sent: 0,
    failed: 0,
    skipped: [],
    details: [],
  };
  if (!result.configured && !opts.dryRun) {
    result.skipped.push("RESEND_API_KEY not set; nothing sent");
    return result;
  }

  const supabase = createAdminClient();
  const cols =
    "id, email, created_at, trial_ends_at, trial_used_at, timezone, pro_source, email_unsubscribed_at";

  // 1. Candidates: recent sign-ups and anyone in a trial.
  let recentQ = supabase.from("users").select(cols).gte("created_at", new Date(nowMs - 4 * DAY).toISOString()).limit(5000);
  let trialQ = supabase
    .from("users")
    .select(cols)
    .not("trial_ends_at", "is", null)
    .gt("trial_ends_at", now.toISOString())
    .limit(5000);
  if (opts.onlyUserId) {
    recentQ = recentQ.eq("id", opts.onlyUserId);
    trialQ = trialQ.eq("id", opts.onlyUserId);
  }
  const [{ data: recent, error: e1 }, { data: trialing, error: e2 }] = await Promise.all([recentQ, trialQ]);
  if (e1 || e2) throw new Error(`users read failed: ${(e1 ?? e2)!.message}`);
  const people = new Map<string, Person>();
  for (const p of [...(recent ?? []), ...(trialing ?? [])] as Person[]) {
    if (p.email) people.set(p.id, p);
  }
  result.considered = people.size;
  if (people.size === 0) return result;
  const ids = [...people.keys()];

  // 2. What they've already been sent, and shelf sizes.
  const [{ data: sends }, { data: shelf }] = await Promise.all([
    supabase.from("email_sends").select("user_id, campaign, dedupe_key, sent_at, status").in("user_id", ids),
    supabase.from("collection_items").select("user_id").in("user_id", ids),
  ]);
  const sentKeys = new Set((sends ?? []).map((s) => `${s.user_id}|${s.campaign}|${s.dedupe_key}`));
  const lastOptional = new Map<string, number>();
  const welcomeAt = new Map<string, number>();
  for (const s of sends ?? []) {
    const t = Date.parse(s.sent_at);
    if (OPTIONAL.includes(s.campaign as Campaign)) {
      lastOptional.set(s.user_id, Math.max(lastOptional.get(s.user_id) ?? 0, t));
    }
    if (s.campaign === "welcome") welcomeAt.set(s.user_id, t);
  }
  const shelfCount = new Map<string, number>();
  for (const r of shelf ?? []) shelfCount.set(r.user_id, (shelfCount.get(r.user_id) ?? 0) + 1);

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://spritzofficial.app";
  const postalAddress = process.env.EMAIL_POSTAL_ADDRESS || null;
  if (!postalAddress) result.skipped.push("EMAIL_POSTAL_ADDRESS not set (CAN-SPAM wants one in the footer)");

  // 3. Decide one email per person.
  for (const p of people.values()) {
    const tz = p.timezone || DEFAULT_TZ;
    const hour = localHour(tz, now);
    const daytime = hour >= 8 && hour < 21;
    const unsubscribed = Boolean(p.email_unsubscribed_at);
    const optionalOk =
      !unsubscribed && daytime && nowMs - (lastOptional.get(p.id) ?? 0) >= 20 * HOUR;
    const created = Date.parse(p.created_at);
    const has = (c: Campaign, key = "once") => sentKeys.has(`${p.id}|${c}|${key}`);

    let pick: { campaign: Campaign; key: string } | null = null;
    const trialKey = p.trial_ends_at ?? "";
    const endsMs = p.trial_ends_at ? Date.parse(p.trial_ends_at) : NaN;
    const startedMs = p.trial_used_at ? Date.parse(p.trial_used_at) : NaN;
    const inTrial = Number.isFinite(endsMs) && endsMs > nowMs;
    const left = endsMs - nowMs;

    if (inTrial && left <= 2.5 * DAY && !has("trial_ending", trialKey)) {
      pick = { campaign: "trial_ending", key: trialKey };
    } else if (
      inTrial &&
      Number.isFinite(startedMs) &&
      nowMs - startedMs <= 2 * DAY &&
      left > 2.5 * DAY &&
      !has("trial_started", trialKey)
    ) {
      pick = { campaign: "trial_started", key: trialKey };
    } else if (optionalOk && nowMs - created <= 3 * DAY && !has("welcome")) {
      pick = { campaign: "welcome", key: "once" };
    } else if (
      optionalOk &&
      inTrial &&
      Number.isFinite(startedMs) &&
      nowMs - startedMs >= 2 * DAY &&
      left > 3 * DAY &&
      !has("trial_midpoint", trialKey)
    ) {
      pick = { campaign: "trial_midpoint", key: trialKey };
    } else if (
      optionalOk &&
      nowMs - created >= 20 * HOUR &&
      nowMs - created <= 4 * DAY &&
      (shelfCount.get(p.id) ?? 0) === 0 &&
      welcomeAt.has(p.id) &&
      nowMs - (welcomeAt.get(p.id) ?? 0) >= 12 * HOUR &&
      !has("shelf_nudge")
    ) {
      pick = { campaign: "shelf_nudge", key: "once" };
    }
    if (!pick) continue;
    result.planned[pick.campaign]++;

    const ctx: TemplateCtx = { appUrl, unsubscribeUrl: unsubscribeUrl(p.id), postalAddress };
    const trial: TrialInfo | null = p.trial_ends_at
      ? {
          endsOn: formatDay(p.trial_ends_at, tz, { weekday: "long", month: "long", day: "numeric" }),
          source: p.pro_source,
        }
      : null;
    let mail: Rendered;
    switch (pick.campaign) {
      case "welcome":
        mail = welcomeEmail(ctx);
        break;
      case "shelf_nudge":
        mail = shelfNudgeEmail(ctx);
        break;
      case "trial_started":
        mail = trialStartedEmail(ctx, trial!);
        break;
      case "trial_midpoint":
        mail = trialMidpointEmail(ctx, trial!, shelfCount.get(p.id) ?? 0);
        break;
      case "trial_ending":
        mail = trialEndingEmail(ctx, trial!, formatDay(p.trial_ends_at!, tz, { weekday: "long" }));
        break;
      default:
        continue;
    }

    if (opts.dryRun) {
      result.details.push(`${p.id} -> ${pick.campaign} ("${mail.subject}")`);
      continue;
    }

    // Claim first: the unique key turns a duplicate run into a no-op.
    const { error: claimErr } = await supabase
      .from("email_sends")
      .insert({ user_id: p.id, campaign: pick.campaign, dedupe_key: pick.key, status: "sending" });
    if (claimErr) {
      result.details.push(`${p.id} ${pick.campaign}: already claimed`);
      continue;
    }
    try {
      const { id } = await sendEmail({
        userId: p.id,
        to: p.email!,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        campaign: pick.campaign,
        idempotencyKey: `${p.id}:${pick.campaign}:${pick.key}`,
      });
      await supabase
        .from("email_sends")
        .update({ status: "sent", resend_id: id, sent_at: new Date().toISOString() })
        .eq("user_id", p.id)
        .eq("campaign", pick.campaign)
        .eq("dedupe_key", pick.key);
      result.sent++;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      result.failed++;
      result.details.push(`${p.id} ${pick.campaign}: ${msg}`);
      // 4xx (bad address, rejected): keep the row so it isn't retried.
      // Anything else (5xx, network): release the claim, retry next hour.
      if (/resend 4\d\d/.test(msg)) {
        await supabase
          .from("email_sends")
          .update({ status: "failed", error: msg.slice(0, 500) })
          .eq("user_id", p.id)
          .eq("campaign", pick.campaign)
          .eq("dedupe_key", pick.key);
      } else {
        await supabase
          .from("email_sends")
          .delete()
          .eq("user_id", p.id)
          .eq("campaign", pick.campaign)
          .eq("dedupe_key", pick.key);
      }
    }
  }
  return result;
}

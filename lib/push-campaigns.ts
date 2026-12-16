// The hourly push campaigns (D40). SERVER ONLY.
//
// Spec: docs/superpowers/specs/2026-12-03-push-campaigns-design.md
//
// runHourly() is called by app/api/cron/push-hourly once an hour (24 daily
// Vercel cron entries in vercel.json). Every
// campaign is a window in the person's LOCAL time plus an "already sent"
// check against push_sends, so a late run, a dropped run or a doubled run
// all come out right. In priority order:
//
//   day1_match    the day after signup, 18–21h, once ever        (capped)
//   weekly_recap  Sunday 18–21h, 2+ logged days that week         (capped)
//   winback       inactive 7+ days, 12–15h, 2 per lapse           (capped)
//   checkin       8–11h, opted in, nothing logged today           (exempt)
//
// "Capped" = one capped push per person inside 20 hours, shared with the
// daily scan follow-up. The check-in is a reminder the person turned on,
// so like the trial reminders it neither counts nor is counted.
//
// Only people with an enabled push token are ever considered, which keeps
// every query small: the candidate set is the token table.

import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { allows } from "@/lib/push-prefs";
import {
  cappedSince,
  deliver,
  emptyTally,
  tokensFor,
  type DeliverTally,
  type Message,
  type PushToken,
} from "@/lib/push-deliver";
import { addDays, checkinDueToday, hashOf, inWindow, localClock, localDayOf } from "@/lib/push-schedule";
import { streakEndingOn } from "@/lib/streak";
import { getSeasonalPicks } from "@/lib/discovery/lists";
import { seasonFor } from "@/lib/discovery/season";

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const CAP_HOURS = 20;

export const CHECKIN_HOUR = 8;
export const DAY1_HOUR = 18;
export const RECAP_HOUR = 18;
export const WINBACK_HOUR = 12;
export const WINBACK_AFTER_DAYS = 7;
export const WINBACK_MAX_PER_LAPSE = 2;
export const WINBACK_GAP_DAYS = 6;

type Admin = ReturnType<typeof createAdminClient>;

interface Person {
  id: string;
  /** Clerk user id: the PostHog distinct id. */
  clerkId: string | null;
  tz: string | null;
  createdAt: string | null;
  /** Newest of users.last_active_at and the tokens' last_seen. */
  lastActiveMs: number | null;
  prefs: unknown;
  tokens: PushToken[];
}

interface Ctx {
  supabase: Admin;
  now: Date;
  nowMs: number;
  people: Map<string, Person>;
  /** Got a capped push in the last 20h, or earlier in this run. */
  capped: Set<string>;
  /** push_sends from the last 15 days for these people, newest first. */
  recent: Array<{ user_id: string; campaign: string; sent_at: string }>;
  /** Report who would get what, send nothing. */
  dryRun: boolean;
  seasonalIds: () => Promise<Set<string>>;
}

export interface CampaignResult extends DeliverTally {
  eligible: number;
}

export interface HourlyResult {
  people: number;
  day1_match: CampaignResult;
  weekly_recap: CampaignResult;
  winback: CampaignResult;
  checkin: CampaignResult;
}

function result(): CampaignResult {
  return { eligible: 0, ...emptyTally() };
}

function sentRecently(ctx: Ctx, userId: string, campaign: string, withinMs: number): boolean {
  const since = ctx.nowMs - withinMs;
  return ctx.recent.some(
    (r) => r.user_id === userId && r.campaign === campaign && Date.parse(r.sent_at) >= since,
  );
}

/** deliver(), or in a dry run a line saying what would have gone out. */
async function send(ctx: Ctx, p: Person, msg: Message, out: CampaignResult): Promise<void> {
  if (ctx.dryRun) {
    out.sent++;
    out.details.push(`[dry] ${msg.campaign} -> ${p.id}: "${msg.title}" / "${msg.body}" -> ${msg.path}`);
    return;
  }
  await deliver(ctx.supabase, p.id, p.tokens, { ...msg, distinctId: p.clerkId }, out);
}

// ------------------------------------------------------------- context

/** Test seams. Production passes nothing. */
export interface HourlyDeps {
  supabase?: Admin;
  /** Fragrance ids on the current seasonal lists (men + women). */
  seasonalIds?: () => Promise<Set<string>>;
}

async function currentSeasonalIds(): Promise<Set<string>> {
  const [men, women] = await Promise.all([getSeasonalPicks("men"), getSeasonalPicks("women")]);
  return new Set([...men.rows, ...women.rows].map((r) => r.id));
}

async function loadContext(now: Date, onlyUserId: string | undefined, dryRun: boolean, deps: HourlyDeps): Promise<Ctx> {
  const supabase = deps.supabase ?? createAdminClient();
  const nowMs = now.getTime();

  let tq = supabase
    .from("push_tokens")
    .select("id, user_id, token, platform, last_seen")
    .eq("enabled", true)
    .limit(20000);
  if (onlyUserId) tq = tq.eq("user_id", onlyUserId);
  const { data: tokenRows, error } = await tq;
  if (error) throw new Error(`push_tokens read failed: ${error.message}`);

  const userIds = [...new Set((tokenRows ?? []).map((t) => t.user_id))];
  const people = new Map<string, Person>();
  if (userIds.length === 0) {
    return { supabase, now, nowMs, people, capped: new Set(), recent: [], dryRun, seasonalIds: deps.seasonalIds ?? currentSeasonalIds };
  }

  const { data: users } = await supabase
    .from("users")
    .select("id, clerk_user_id, timezone, created_at, last_active_at, push_prefs")
    .in("id", userIds);
  const tokens = await tokensFor(supabase, userIds);

  const lastSeen = new Map<string, number>();
  for (const t of tokenRows ?? []) {
    const ms = Date.parse(t.last_seen);
    if (!Number.isNaN(ms)) lastSeen.set(t.user_id, Math.max(lastSeen.get(t.user_id) ?? 0, ms));
  }

  for (const u of users ?? []) {
    const active = u.last_active_at ? Date.parse(u.last_active_at) : NaN;
    const seen = lastSeen.get(u.id);
    const candidates = [active, seen ?? NaN].filter((x) => !Number.isNaN(x));
    people.set(u.id, {
      id: u.id,
      clerkId: u.clerk_user_id ?? null,
      tz: u.timezone,
      createdAt: u.created_at,
      lastActiveMs: candidates.length ? Math.max(...candidates) : null,
      prefs: u.push_prefs,
      tokens: tokens.get(u.id) ?? [],
    });
  }

  const capped = await cappedSince(supabase, userIds, new Date(nowMs - CAP_HOURS * HOUR).toISOString());
  const { data: recent } = await supabase
    .from("push_sends")
    .select("user_id, campaign, sent_at")
    .in("user_id", userIds)
    .gte("sent_at", new Date(nowMs - 15 * DAY).toISOString())
    .order("sent_at", { ascending: false })
    .limit(20000);

  return {
    supabase,
    now,
    nowMs,
    people,
    capped,
    recent: recent ?? [],
    dryRun,
    seasonalIds: deps.seasonalIds ?? currentSeasonalIds,
  };
}

// -------------------------------------------------------- day-1 match

async function runDay1Match(ctx: Ctx): Promise<CampaignResult> {
  const out = result();
  const due: Person[] = [];
  for (const p of ctx.people.values()) {
    if (!p.createdAt || p.tokens.length === 0) continue;
    const age = ctx.nowMs - Date.parse(p.createdAt);
    if (age < 20 * HOUR || age > 60 * HOUR) continue;
    const clock = localClock(ctx.now, p.tz);
    const signupDay = localDayOf(p.createdAt, p.tz);
    if (clock.day !== addDays(signupDay, 1) || !inWindow(clock.hour, DAY1_HOUR)) continue;
    // Came back on a later local day = no nudge needed.
    if (p.lastActiveMs !== null && localDayOf(new Date(p.lastActiveMs).toISOString(), p.tz) > signupDay) continue;
    if (!allows(p.prefs, "day1_match") || ctx.capped.has(p.id)) continue;
    due.push(p);
  }
  if (due.length === 0) return out;

  // Once ever: look further back than ctx.recent.
  const { data: ever } = await ctx.supabase
    .from("push_sends")
    .select("user_id")
    .eq("campaign", "day1_match")
    .in("user_id", due.map((p) => p.id));
  const already = new Set((ever ?? []).map((r) => r.user_id));

  for (const p of due) {
    if (already.has(p.id)) continue;
    const { data: shelf } = await ctx.supabase
      .from("collection_items")
      .select("fragrance_id, status, added_at, fragrance:fragrances(id, name)")
      .eq("user_id", p.id)
      .order("added_at", { ascending: false })
      .limit(200);
    const items = (shelf ?? []) as unknown as Array<{
      fragrance_id: string;
      status: "own" | "tried" | "wishlist";
      fragrance: { id: string; name: string } | null;
    }>;
    const seed = items.find((i) => i.fragrance);
    if (!seed?.fragrance) continue;
    out.eligible++;

    const onShelf = new Set(items.map((i) => i.fragrance_id));
    const { data: similar } = await ctx.supabase.rpc("find_similar_fragrances", {
      p_id: seed.fragrance_id,
      p_limit: 12,
    });
    const pick = ((similar ?? []) as Array<{ id: string; name: string; house: string }>).find(
      (f) => !onShelf.has(f.id),
    );
    if (!pick) {
      out.details.push(`day1_match: no pick for ${seed.fragrance.name}`);
      continue;
    }

    const because =
      seed.status === "own"
        ? `Since you own ${seed.fragrance.name}`
        : seed.status === "tried"
          ? `Since you've tried ${seed.fragrance.name}`
          : `Since ${seed.fragrance.name} is on your wishlist`;

    await send(
      ctx,
      p,
      {
        campaign: "day1_match",
        title: "One for you",
        body: `${because}, you'd probably like ${pick.name} by ${pick.house}.`,
        path: `/fragrance/${pick.id}`,
        fragranceId: pick.id,
      },
      out,
    );
    ctx.capped.add(p.id);
  }
  return out;
}

// ------------------------------------------------------- weekly recap

async function runWeeklyRecap(ctx: Ctx): Promise<CampaignResult> {
  const out = result();
  for (const p of ctx.people.values()) {
    if (p.tokens.length === 0 || ctx.capped.has(p.id)) continue;
    const clock = localClock(ctx.now, p.tz);
    if (clock.weekday !== 0 || !inWindow(clock.hour, RECAP_HOUR)) continue;
    if (!allows(p.prefs, "weekly_recap")) continue;
    if (sentRecently(ctx, p.id, "weekly_recap", 6 * DAY)) continue;

    const from = addDays(clock.day, -6);
    const { data: rows } = await ctx.supabase
      .from("wear_log")
      .select("worn_on, fragrance:fragrances(id, name)")
      .eq("user_id", p.id)
      .gte("worn_on", from)
      .lte("worn_on", clock.day);
    const entries = (rows ?? []) as unknown as Array<{
      worn_on: string;
      fragrance: { id: string; name: string } | null;
    }>;
    const days = new Set(entries.map((e) => e.worn_on));
    if (days.size < 2) continue;
    out.eligible++;

    const byBottle = new Map<string, { name: string; days: Set<string> }>();
    for (const e of entries) {
      if (!e.fragrance) continue;
      const cur = byBottle.get(e.fragrance.id) ?? { name: e.fragrance.name, days: new Set<string>() };
      cur.days.add(e.worn_on);
      byBottle.set(e.fragrance.id, cur);
    }
    const ranked = [...byBottle.values()].sort((a, b) => b.days.size - a.days.size || a.name.localeCompare(b.name));
    if (ranked.length === 0) continue;
    const body =
      ranked.length === 1
        ? `You wore ${ranked[0].name} ${ranked[0].days.size} days this week.`
        : `You wore ${ranked.length} bottles this week. Most reached for: ${ranked[0].name}.`;

    await send(
      ctx,
      p,
      { campaign: "weekly_recap", title: "Your week in scent", body, path: "/account/history?recap=week" },
      out,
    );
    ctx.capped.add(p.id);
  }
  return out;
}

// ------------------------------------------------------------ win-back

const SEASON_LABEL = { spring: "Spring", summer: "Summer", fall: "Fall", winter: "Winter" } as const;

async function runWinback(ctx: Ctx): Promise<CampaignResult> {
  const out = result();
  const due: Person[] = [];
  for (const p of ctx.people.values()) {
    if (p.tokens.length === 0 || p.lastActiveMs === null || ctx.capped.has(p.id)) continue;
    if (ctx.nowMs - p.lastActiveMs < WINBACK_AFTER_DAYS * DAY) continue;
    if (!inWindow(localClock(ctx.now, p.tz).hour, WINBACK_HOUR)) continue;
    if (!allows(p.prefs, "winback")) continue;
    const thisLapse = ctx.recent.filter(
      (r) => r.user_id === p.id && r.campaign === "winback" && Date.parse(r.sent_at) > p.lastActiveMs!,
    );
    if (thisLapse.length >= WINBACK_MAX_PER_LAPSE) continue;
    if (thisLapse.some((r) => ctx.nowMs - Date.parse(r.sent_at) < WINBACK_GAP_DAYS * DAY)) continue;
    // ctx.recent only reaches back 15 days: older lapses check the table.
    if (ctx.nowMs - p.lastActiveMs > 14 * DAY) {
      const { count } = await ctx.supabase
        .from("push_sends")
        .select("id", { count: "exact", head: true })
        .eq("user_id", p.id)
        .eq("campaign", "winback")
        .gt("sent_at", new Date(p.lastActiveMs).toISOString());
      if ((count ?? 0) >= WINBACK_MAX_PER_LAPSE) continue;
    }
    due.push(p);
  }
  out.eligible = due.length;
  if (due.length === 0) return out;

  const listIds = await ctx.seasonalIds().catch(() => new Set<string>());
  const label = SEASON_LABEL[seasonFor(ctx.now)];

  const { data: wish } = await ctx.supabase
    .from("collection_items")
    .select("user_id, fragrance_id")
    .eq("status", "wishlist")
    .in("user_id", due.map((p) => p.id));
  const overlap = new Map<string, number>();
  for (const w of wish ?? []) {
    if (listIds.has(w.fragrance_id)) overlap.set(w.user_id, (overlap.get(w.user_id) ?? 0) + 1);
  }

  for (const p of due) {
    const n = overlap.get(p.id) ?? 0;
    const body =
      n === 0
        ? "See what made the list this time."
        : `${n === 1 ? "One of them is" : `${n} of them are`} on your wishlist. See what made the list.`;
    await send(
      ctx,
      p,
      { campaign: "winback", title: `${label} picks just updated`, body, path: "/" },
      out,
    );
    ctx.capped.add(p.id);
  }
  return out;
}

// ------------------------------------------------------------ check-in

async function runCheckin(ctx: Ctx): Promise<CampaignResult> {
  const out = result();
  for (const p of ctx.people.values()) {
    if (p.tokens.length === 0 || !allows(p.prefs, "checkin")) continue;
    const clock = localClock(ctx.now, p.tz);
    if (!inWindow(clock.hour, CHECKIN_HOUR)) continue;
    if (sentRecently(ctx, p.id, "checkin", CAP_HOURS * HOUR)) continue;

    const [{ data: owned }, { data: wears }] = await Promise.all([
      ctx.supabase
        .from("collection_items")
        .select("fragrance:fragrances(id, name)")
        .eq("user_id", p.id)
        .eq("status", "own")
        .limit(200),
      ctx.supabase
        .from("wear_log")
        .select("worn_on, created_at")
        .eq("user_id", p.id)
        .order("created_at", { ascending: false })
        .limit(400),
    ]);
    const bottles = ((owned ?? []) as unknown as Array<{ fragrance: { id: string; name: string } | null }>)
      .map((r) => r.fragrance)
      .filter((f): f is { id: string; name: string } => !!f);
    if (bottles.length === 0) continue;
    const days = new Set((wears ?? []).map((w) => w.worn_on));
    if (days.has(clock.day)) continue;

    // Back-off: check-ins sent since the newest log, with no log after them.
    const lastLogMs = wears?.[0] ? Date.parse(wears[0].created_at) : 0;
    const ignored = ctx.recent.filter(
      (r) => r.user_id === p.id && r.campaign === "checkin" && Date.parse(r.sent_at) > lastLogMs,
    ).length;
    if (!checkinDueToday(clock.weekday, ignored)) continue;
    out.eligible++;

    const yesterdayStreak = streakEndingOn(days, addDays(clock.day, -1));
    const h = hashOf(`${p.id}:${clock.day}`);
    let title: string;
    let body: string;
    if (yesterdayStreak >= 2) {
      title = `Day ${yesterdayStreak + 1} is one tap away`;
      body = "What are you wearing today?";
    } else if (h % 2 === 0) {
      title = "What are you wearing today?";
      body = "Tap to log it. Takes a second.";
    } else {
      const bottle = bottles[h % bottles.length];
      title = `${bottle.name} again, or switching it up?`;
      body = "Log today's pick.";
    }

    await send(ctx, p, { campaign: "checkin", title, body, path: "/" }, out);
  }
  return out;
}

// --------------------------------------------------------------- entry

export async function runHourly(
  opts: { now?: Date; onlyUserId?: string; dryRun?: boolean; deps?: HourlyDeps } = {},
): Promise<HourlyResult & { dryRun: boolean }> {
  const ctx = await loadContext(opts.now ?? new Date(), opts.onlyUserId, opts.dryRun ?? false, opts.deps ?? {});
  // Sequential on purpose: each capped campaign adds to ctx.capped, which
  // is what makes the priority order real.
  const day1 = await runDay1Match(ctx);
  const recap = await runWeeklyRecap(ctx);
  const winback = await runWinback(ctx);
  const checkin = await runCheckin(ctx);
  return { people: ctx.people.size, dryRun: ctx.dryRun, day1_match: day1, weekly_recap: recap, winback, checkin };
}

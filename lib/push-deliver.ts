// Shared delivery for the push campaigns (D40). SERVER ONLY.
//
// The same four steps lib/push-scan-followup.ts does inline, once:
// write the push_sends row first (so its id rides in the payload), send
// through APNs or FCM by the token's platform, record the provider's
// answer, and disable a dead token rather than retry it.

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendApns } from "@/lib/apns";
import { sendFcm } from "@/lib/fcm";
import { CAP_EXEMPT_CAMPAIGNS, channelFor } from "@/lib/push-prefs";
import { captureServer } from "@/lib/posthog-server";

// Swappable for scripts/test-push-campaigns.ts; production never touches it.
const hooks = { apns: sendApns, fcm: sendFcm, capture: captureServer };
export function __setDeliverHooks(next: Partial<typeof hooks>): void {
  Object.assign(hooks, next);
}

/**
 * `push_sent` in PostHog for one notification handed to Apple or Google
 * (D44). Keyed on the Clerk user id, the same distinct id the app's
 * `push_opened` uses, so sent vs opened lines up per person and campaign.
 * status 0 = transport error (never reached the provider). Never throws.
 */
export async function reportPushSent(
  distinctId: string | null | undefined,
  campaign: string,
  platform: "ios" | "android",
  status: number,
): Promise<void> {
  if (!distinctId) return;
  await hooks.capture(distinctId, "push_sent", {
    campaign,
    platform,
    delivered: status === 200,
    status,
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;

export interface PushToken {
  id: string;
  user_id: string;
  token: string;
  platform: "ios" | "android";
}

export interface DeliverTally {
  sent: number;
  failed: number;
  tokensDisabled: number;
  details: string[];
}

export function emptyTally(): DeliverTally {
  return { sent: 0, failed: 0, tokensDisabled: 0, details: [] };
}

/** Enabled tokens for these users, grouped by user. */
export async function tokensFor(supabase: Admin, userIds: string[]): Promise<Map<string, PushToken[]>> {
  const out = new Map<string, PushToken[]>();
  if (userIds.length === 0) return out;
  const { data } = await supabase
    .from("push_tokens")
    .select("id, user_id, token, platform")
    .in("user_id", userIds)
    .eq("enabled", true);
  for (const t of (data ?? []) as PushToken[]) {
    const list = out.get(t.user_id) ?? [];
    list.push(t);
    out.set(t.user_id, list);
  }
  return out;
}

/**
 * Users who already got a capped push since `sinceIso`. Exempt campaigns
 * (trial reminders, the check-in) don't count.
 */
export async function cappedSince(supabase: Admin, userIds: string[], sinceIso: string): Promise<Set<string>> {
  const out = new Set<string>();
  if (userIds.length === 0) return out;
  const { data } = await supabase
    .from("push_sends")
    .select("user_id, campaign")
    .in("user_id", userIds)
    .gte("sent_at", sinceIso);
  for (const r of data ?? []) {
    if (!CAP_EXEMPT_CAMPAIGNS.includes(r.campaign)) out.add(r.user_id);
  }
  return out;
}

export interface Message {
  campaign: string;
  title: string;
  body: string;
  /** In-app path the tap opens. */
  path: string;
  fragranceId?: string | null;
  /** Clerk user id, for the push_sent analytics event. */
  distinctId?: string | null;
}

/** Send one message to every enabled token a user has. */
export async function deliver(
  supabase: Admin,
  userId: string,
  tokens: PushToken[],
  msg: Message,
  tally: DeliverTally,
): Promise<void> {
  for (const t of tokens) {
    const provider = t.platform === "android" ? "fcm" : "apns";
    const { data: row, error } = await supabase
      .from("push_sends")
      .insert({
        user_id: userId,
        token_id: t.id,
        campaign: msg.campaign,
        fragrance_id: msg.fragranceId ?? null,
      })
      .select("id")
      .single();
    if (error || !row) {
      tally.failed++;
      tally.details.push(`push_sends insert failed: ${error?.message}`);
      continue;
    }

    const payload = {
      title: msg.title,
      body: msg.body,
      path: msg.path,
      sendId: row.id as string,
      campaign: msg.campaign,
    };

    try {
      const r =
        t.platform === "android"
          ? await hooks.fcm(t.token, { ...payload, channelId: channelFor(msg.campaign) })
          : await hooks.apns(t.token, payload);
      await supabase.from("push_sends").update({ apns_status: r.status, apns_reason: r.reason }).eq("id", row.id);
      await reportPushSent(msg.distinctId, msg.campaign, t.platform, r.status);
      if (r.status === 200) {
        tally.sent++;
      } else {
        tally.failed++;
        tally.details.push(`${msg.campaign}: ${provider} ${r.status} ${r.reason ?? ""} for user ${userId}`);
        if (r.tokenDead) {
          await supabase.from("push_tokens").update({ enabled: false }).eq("id", t.id);
          tally.tokensDisabled++;
        }
      }
    } catch (e) {
      tally.failed++;
      const m = e instanceof Error ? e.message : String(e);
      tally.details.push(`${msg.campaign}: ${provider} transport error: ${m}`);
      await supabase.from("push_sends").update({ apns_status: 0, apns_reason: m.slice(0, 120) }).eq("id", row.id);
      await reportPushSent(msg.distinctId, msg.campaign, t.platform, 0);
    }
  }
}

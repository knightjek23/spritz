// Notification categories (D40). Shared by the server (campaign filters),
// the prefs API, the Account rows and the Android channels. No server-only
// imports, so the client can read the labels too.
//
// users.push_prefs is a jsonb of booleans; a missing key means the default
// below. Only `checkin` starts off: it's a daily reminder, so the person
// turns it on themselves (the offer under "You're wearing X").

export type PushPrefKey = "checkin" | "recap" | "picks" | "account";

export const PUSH_PREF_KEYS: PushPrefKey[] = ["checkin", "recap", "picks", "account"];

export type PushPrefs = Record<PushPrefKey, boolean>;

export const PUSH_PREF_DEFAULTS: PushPrefs = {
  checkin: false,
  recap: true,
  picks: true,
  account: true,
};

export interface PushCategory {
  key: PushPrefKey;
  /** Account row label and Android channel name. */
  label: string;
  /** Account row helper line and Android channel description. */
  description: string;
  /** Android notification channel id. */
  channelId: string;
}

export const PUSH_CATEGORIES: PushCategory[] = [
  {
    key: "checkin",
    label: "Morning check-in",
    description: "8am, only on days you haven't logged what you're wearing.",
    channelId: "spritz_checkin",
  },
  {
    key: "recap",
    label: "Weekly recap",
    description: "Sunday evening, when you've logged at least two days that week.",
    channelId: "spritz_recap",
  },
  {
    key: "picks",
    label: "Picks for you",
    description: "Scan follow-ups and the odd pick that fits your shelf. Never more than one a day.",
    // The id slice 5 shipped with, so existing installs keep their setting.
    channelId: "spritz_followups",
  },
  {
    key: "account",
    label: "Trial and account",
    description: "Reminders before a free trial ends.",
    channelId: "spritz_account",
  },
];

/** Every campaign name written to push_sends.campaign, mapped to its category. */
export const CAMPAIGN_CATEGORY: Record<string, PushPrefKey> = {
  checkin: "checkin",
  weekly_recap: "recap",
  scan_followup: "picks",
  day1_match: "picks",
  winback: "picks",
  trial_day1: "account",
  trial_day5: "account",
  trial_day7: "account",
};

/**
 * Campaigns outside the one-a-day cap, both ways: they never block another
 * push and are never blocked. Trial reminders because the pricing page
 * promises the day-5 one; the check-in because the person asked for it.
 */
export const CAP_EXEMPT_CAMPAIGNS = ["checkin", "trial_day1", "trial_day5", "trial_day7"];

export function channelFor(campaign: string): string {
  const key = CAMPAIGN_CATEGORY[campaign] ?? "picks";
  return PUSH_CATEGORIES.find((c) => c.key === key)!.channelId;
}

/** Stored jsonb (anything) -> full prefs with defaults filled in. */
export function resolvePrefs(stored: unknown): PushPrefs {
  const out: PushPrefs = { ...PUSH_PREF_DEFAULTS };
  if (stored && typeof stored === "object") {
    for (const k of PUSH_PREF_KEYS) {
      const v = (stored as Record<string, unknown>)[k];
      if (typeof v === "boolean") out[k] = v;
    }
  }
  return out;
}

/** Whether a campaign may go to someone with these stored prefs. */
export function allows(stored: unknown, campaign: string): boolean {
  const key = CAMPAIGN_CATEGORY[campaign];
  if (!key) return true;
  return resolvePrefs(stored)[key];
}

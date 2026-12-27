"use client";

// Client analytics helper: one place every product event goes through.
// No-op when PostHog isn't loaded (no key set, or blocked), so callers never
// need to guard. Event names follow object_verb in the past tense; see the
// event spec approved 2026-10-30 (docs: claude/spritz-analytics-plan.md).

type PostHogLike = {
  capture: (event: string, props?: Record<string, unknown>) => void;
};

function ph(): PostHogLike | null {
  if (typeof window === "undefined") return null;
  const p = (window as unknown as { posthog?: PostHogLike }).posthog;
  return p && typeof p.capture === "function" ? p : null;
}

export type AnalyticsEvent =
  | "scan_started"
  | "scan_completed"
  | "fragrance_viewed"
  | "shelf_item_added"
  | "paywall_viewed"
  | "paywall_dismissed"
  | "purchase_started"
  | "store_button_clicked"
  // A Buy tap on a retailer link (lib/buy-tap.ts). Not the Pro checkout,
  // which is purchase_started.
  | "buy_clicked"
  // The Buy button scrolled into view on a fragrance page. Props:
  // { fragrance_id, retailer, price_shown, offer_count }.
  | "buy_cta_viewed"
  // A person who is already signed in landed on /sign-in or /sign-up: the
  // server refused their session somewhere and redirected. Props:
  // { page, to, seconds_since_load, native }.
  | "signin_bounced"
  // The shelf list failed to load twice in a row. Props: { tab }.
  | "shelf_load_failed"
  // A notification tap opened the app (D40). Props: { campaign }.
  | "push_opened"
  // The check-in / shelf-add notification offers (D40). Props: { offer, answer }.
  | "push_offer_answered"
  // Find it nearby (D42). No coordinates or ZIP codes in any property.
  // nearby_opened { fragrance_id, house }
  // nearby_searched { method: "geo" | "zip", result_count, nearest }
  // nearby_directions_clicked { retailer }
  // nearby_stock_clicked { retailer, affiliate }
  | "nearby_opened"
  | "nearby_searched"
  | "nearby_directions_clicked"
  | "nearby_stock_clicked"
  // "More fragrance shops nearby" opened the maps app (spec 12.3). Props: { method }.
  | "nearby_more_shops_clicked"
  // "Call" on a select-stores row (spec 12.1). Props: { retailer }.
  | "nearby_call_clicked"
  // Find a fragrance (D45). Slugs and counts only, nothing typed by hand.
  // find_searched { genders, houses, families, notes, results?, surface: "home" | "library" | "find" }
  // find_result_opened { fragrance_id, position, close_match }
  | "find_searched"
  | "find_result_opened"
  // Gender on the account (D46).
  // gender_prompt_shown { where: "welcome" | "sheet" }
  // gender_answered { where: "welcome" | "sheet" | "account", answer: "male" | "female" | "other" | "prefer_not_to_say" | "closed" }
  //   also sets (or clears) the person property `gender`.
  | "gender_prompt_shown"
  | "gender_answered"
  // New Year sale home banner. Props: { sale_id }.
  | "sale_banner_shown"
  | "sale_banner_tapped"
  | "sale_banner_dismissed"
  // Google / Apple sign-in in the app (lib/native-auth.ts). Props: { step:
  // "started" | "returned" | "complete" | "failed", strategy, ms since the
  // tap, reason? }. Started without returned = lost in the browser sheet.
  | "native_signin";

export function track(event: AnalyticsEvent, props: Record<string, unknown> = {}) {
  ph()?.capture(event, props);
}

/** Operational diagnostics (not product analytics): e.g. why store prices failed to load. */
export function trackDiagnostic(
  event: "store_prices_unavailable" | "store_prices_loaded" | "paywall_skipped",
  props: Record<string, unknown> = {},
) {
  ph()?.capture(event, props);
}

// ---------- Paywall trigger ----------
// A Pro-gate CTA remembers which feature it was for; /pricing reads it once
// so `paywall_viewed.trigger` says what sent the person there.

const TRIGGER_KEY = "spritz_paywall_trigger";

export function rememberPaywallTrigger(feature: string) {
  try {
    sessionStorage.setItem(TRIGGER_KEY, feature);
  } catch {
    /* storage blocked: trigger falls back to "direct" */
  }
}

export function consumePaywallTrigger(): string | null {
  try {
    const v = sessionStorage.getItem(TRIGGER_KEY);
    sessionStorage.removeItem(TRIGGER_KEY);
    return v;
  } catch {
    return null;
  }
}

// ---------- Route memory ----------
// <PostHogIdentify> records every pathname change here, so a page can ask
// where the person came from (App Router has no reliable referrer).

let currentPath: string | null = null;
let previousPath: string | null = null;

export function notePath(pathname: string) {
  if (pathname === currentPath) return;
  previousPath = currentPath;
  currentPath = pathname;
}

/** The page before `here`, or null when `here` was the landing page. */
export function pathBefore(here: string): string | null {
  // Effects can run before or after the route memory updates, so handle both.
  return currentPath === here ? previousPath : currentPath;
}

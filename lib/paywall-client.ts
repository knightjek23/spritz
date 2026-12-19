"use client";

// Browser side of the paywall rules: per-device storage, the A/B switch and
// the PostHog tag. The rules themselves are in lib/paywall-triggers.ts.
//
// The A/B arm is drawn here and kept in localStorage, not read from a
// PostHog feature flag: the app uses person_profiles 'identified_only', so
// a flag could put someone in the other arm the moment they sign in.

import {
  drawVariant,
  effectiveVariant,
  newState,
  ruleOf,
  testerArm,
  type LegacyIntroState,
  type PaywallState,
  type PaywallTrigger,
  type PaywallVariant,
} from "@/lib/paywall-triggers";

const KEY = "spritz:paywall:v1";
/** The intro sheet's old record; read once to migrate, never written. */
const LEGACY_KEY = "spritz:pro-intro:v1";

/**
 * NEXT_PUBLIC_PAYWALL_TEST: "on" runs the 50/50 test; "intro_sheet" or
 * "one_screen" sends everyone to that arm; unset means the intro sheet.
 */
const TEST_MODE = process.env.NEXT_PUBLIC_PAYWALL_TEST;

// Private mode / blocked storage: keep the state for this page load at least.
let memory: PaywallState | null = null;

export function loadPaywallState(now = Date.now()): PaywallState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PaywallState;
      if (parsed && parsed.v === 1) return parsed;
    }
  } catch {
    /* storage blocked: fall through to the in-memory copy */
  }
  if (memory) return memory;
  let legacy: LegacyIntroState | null = null;
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (raw) legacy = JSON.parse(raw) as LegacyIntroState;
  } catch {
    /* no legacy record */
  }
  const fresh = newState(now, drawVariant(Math.random()), legacy);
  savePaywallState(fresh);
  return fresh;
}

/**
 * A bottle was added to the shelf on `pathname` (D47). Call next to
 * recordShelfAdd() on every add path: fragrance page, Shelf search, and
 * the welcome picks. The first one arms the after-first-add paywall.
 */
export const PAYWALL_SHELF_ADD_EVENT = "spritz:paywall-shelf-add";

export function notePaywallShelfAdd(pathname: string): void {
  if (typeof window === "undefined") return;
  // <ProIntroSheet> (mounted app-wide) records it, so tester devices, which
  // keep their state in memory, are covered too.
  window.dispatchEvent(new CustomEvent(PAYWALL_SHELF_ADD_EVENT, { detail: { pathname } }));
}

export function savePaywallState(state: PaywallState): void {
  memory = state;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* kept in memory for this page load */
  }
}

/** The arm this device is in right now. A tester address overrides the draw. */
export function paywallVariant(email?: string | null): PaywallVariant {
  return testerArm(email) ?? effectiveVariant(loadPaywallState(), TEST_MODE);
}

type PostHogLike = { register: (props: Record<string, unknown>) => void };

/**
 * Put `paywall_variant` (and `paywall_rule`) on every PostHog event from this device. PostHog's
 * snippet loads after hydration, so this retries briefly until it exists.
 */
export function registerPaywallVariant(email?: string | null, attempt = 0): void {
  if (typeof window === "undefined") return;
  const p = (window as unknown as { posthog?: PostHogLike }).posthog;
  if (p && typeof p.register === "function") {
    p.register({
      paywall_variant: paywallVariant(email),
      paywall_tester: testerArm(email) !== null,
      // D47: "shelf_first" devices wait for the first shelf add; "legacy"
      // devices run the D39 rules. Splits next week's before/after read.
      // Tester accounts run on fresh in-memory state, always "shelf_first"
      // (ProIntroSheet), not this device's saved state.
      paywall_rule: testerArm(email) ? "shelf_first" : ruleOf(loadPaywallState()),
    });
  } else if (attempt < 10) {
    window.setTimeout(() => registerPaywallVariant(email, attempt + 1), 500);
  }
}

// ---------- Resume after sign-up ----------
// A signed-out person who taps the one-screen paywall's button is sent to
// sign up. This record brings the paywall back, same plan selected, on the
// first page after they are signed in. localStorage, not sessionStorage:
// native sign-in leaves the web view and may reload it on the way back.

const RESUME_KEY = "spritz:paywall:resume";
const RESUME_TTL_MS = 30 * 60 * 1000;

export interface PaywallResume {
  plan: "monthly" | "annual" | "lifetime";
  trigger: PaywallTrigger;
  at: number;
}

export function savePaywallResume(r: Omit<PaywallResume, "at">): void {
  try {
    localStorage.setItem(RESUME_KEY, JSON.stringify({ ...r, at: Date.now() }));
  } catch {
    /* storage blocked: they land on the app without the paywall, acceptable */
  }
}

export function peekPaywallResume(now = Date.now()): PaywallResume | null {
  try {
    const raw = localStorage.getItem(RESUME_KEY);
    if (!raw) return null;
    const r = JSON.parse(raw) as PaywallResume;
    if (now - r.at > RESUME_TTL_MS) {
      localStorage.removeItem(RESUME_KEY);
      return null;
    }
    return r;
  } catch {
    return null;
  }
}

export function clearPaywallResume(): void {
  try {
    localStorage.removeItem(RESUME_KEY);
  } catch {
    /* nothing to clear */
  }
}

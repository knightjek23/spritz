// Push notifications, client side. No-ops on the web.
//
// Wraps @capacitor/push-notifications so the rest of the app never imports
// it directly: dynamic imports keep the plugin out of the web bundle, and
// every function here returns a harmless value outside the shell.
//
// Permission is a one-shot on iOS: decline the OS prompt and the only way
// back is Settings. That is why the prompt is only ever triggered from the
// primer (components/push-primer.tsx) after the person has said yes to a
// concrete promise, never on launch.
//
// Android (D35): Android 13+ has the same one-shot POST_NOTIFICATIONS
// prompt, driven the same way. Android 12 and older have no permission at
// all, so checkPermissions() says "granted" on a fresh install; the opt-in
// flag below is what keeps D21 (consent at the primer) true there.

import { isNativeApp, nativePlatform } from "./native";
import { PUSH_CATEGORIES, PUSH_PREF_DEFAULTS, type PushPrefKey, type PushPrefs } from "./push-prefs";

export type PushPermission = "prompt" | "granted" | "denied" | "unavailable";

/**
 * First Android versionCode that ships google-services.json. On earlier
 * builds the plugin's register() throws "Default FirebaseApp is not
 * initialized" natively and Android kills the app, and the web cannot
 * catch it. The site serves every installed build at once, so the gate
 * has to read the build number of the shell it is running in; a platform
 * check alone reopened this crash for the closed testers on 2026-09-15,
 * the day the iOS-only gate was lifted ahead of the v2 rollout.
 */
export const ANDROID_MIN_PUSH_BUILD = 2;

let androidPushOk: boolean | null = null;

/**
 * Resolve whether this shell can do push. iOS: always. Android: only from
 * ANDROID_MIN_PUSH_BUILD. Async because the build number comes from the
 * App plugin; the answer is cached for the page's lifetime and
 * isPushSupported() reads the cache. Every path that could reach
 * register() awaits this first, so the sync check can only ever be
 * stale in the safe direction (false).
 */
export async function resolvePushSupport(): Promise<boolean> {
  if (!isNativeApp()) return false;
  if (nativePlatform() !== "android") return true;
  if (androidPushOk === null) {
    try {
      const { App } = await import("@capacitor/app");
      const { build } = await App.getInfo();
      androidPushOk = Number.parseInt(build, 10) >= ANDROID_MIN_PUSH_BUILD;
      console.log(
        `[push] android build ${build}: push ${androidPushOk ? "on" : "off (pre-Firebase build)"}`,
      );
    } catch (e) {
      androidPushOk = false;
      console.warn("[push] could not read the app build; push off", e);
    }
  }
  return androidPushOk;
}

/**
 * Sync view of resolvePushSupport(). False on the web, true on iOS, and on
 * Android whatever resolvePushSupport() last found (false until it has
 * run). Any new platform goes through the same gate first.
 */
export function isPushSupported(): boolean {
  if (!isNativeApp()) return false;
  if (nativePlatform() !== "android") return true;
  return androidPushOk === true;
}

/**
 * Set when the person taps Yes on the primer (or turns the Account toggle
 * on), cleared when they turn it off. iOS does not need it: the OS
 * permission is the record. Android 12 and older do, because there the
 * permission is granted without anyone being asked.
 */
export const OPT_IN_KEY = "spritz:push:opted-in";

export function hasOptedIn(): boolean {
  try {
    return localStorage.getItem(OPT_IN_KEY) === "1";
  } catch {
    return false;
  }
}

function setOptedIn(on: boolean): void {
  try {
    if (on) localStorage.setItem(OPT_IN_KEY, "1");
    else localStorage.removeItem(OPT_IN_KEY);
  } catch {
    /* storage unavailable */
  }
}

/**
 * Whether register-on-launch may run without a fresh Yes. iOS: the OS
 * permission is consent. Android: the permission alone is not, so the
 * local flag has to be there too.
 */
export function mayRegisterOnLaunch(): boolean {
  return nativePlatform() === "ios" || hasOptedIn();
}

/** Android notification channel; must match lib/fcm.ts ANDROID_CHANNEL_ID. */
export const ANDROID_CHANNEL_ID = "spritz_followups";

/**
 * Android 8+ files every notification under a channel and the person
 * manages them per channel in Settings. One channel per category in
 * lib/push-prefs.ts (D40), so Android's own switches match the Account
 * rows. Re-creating a channel only updates its name and description, so
 * this is idempotent and runs on every launch. No-op off Android.
 */
export async function ensureAndroidChannel(): Promise<void> {
  if (nativePlatform() !== "android") return;
  const { PushNotifications } = await import("@capacitor/push-notifications");
  for (const c of PUSH_CATEGORIES) {
    await PushNotifications.createChannel({
      id: c.channelId,
      name: c.label,
      description: c.description,
      importance: 4,
      visibility: 1,
    });
  }
}

/** Storage key for how many times the primer was dismissed with Not now. */
export const PRIMER_DISMISS_KEY = "spritz:push-primer:dismissed";
export const PRIMER_DISMISS_CAP = 3;

export async function getPushPermission(): Promise<PushPermission> {
  if (!(await resolvePushSupport())) return "unavailable";
  const { PushNotifications } = await import("@capacitor/push-notifications");
  const { receive } = await PushNotifications.checkPermissions();
  if (receive === "granted") return "granted";
  if (receive === "denied") return "denied";
  return "prompt";
}

/**
 * Show the OS prompt (if not already answered), register with APNs, and
 * hand the token to the server. Resolves to the resulting permission.
 *
 * The token itself arrives asynchronously through the `registration`
 * listener that NativeAuthBridge owns; this function only kicks it off.
 */
export async function requestPushAndRegister(): Promise<PushPermission> {
  if (!(await resolvePushSupport())) return "unavailable";
  const { PushNotifications } = await import("@capacitor/push-notifications");
  const { receive } = await PushNotifications.requestPermissions();
  if (receive !== "granted") return receive === "denied" ? "denied" : "prompt";
  await ensureAndroidChannel();
  await PushNotifications.register();
  setOptedIn(true);
  return "granted";
}

/** POST the device token to the server. Called from the registration listener. */
export async function saveTokenToServer(token: string): Promise<boolean> {
  const platform = nativePlatform();
  if (platform === "web") return false;
  const res = await fetch("/api/push/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token, platform }),
  });
  return res.ok;
}

/** Turn notifications off server-side. The OS permission is left alone. */
export async function disablePush(): Promise<boolean> {
  const res = await fetch("/api/push/register", { method: "DELETE" });
  if (res.ok) setOptedIn(false);
  return res.ok;
}

/** Server's view: does this user have an enabled token? */
export async function isPushEnabledOnServer(): Promise<boolean> {
  const res = await fetch("/api/push/register", { cache: "no-store" });
  if (!res.ok) return false;
  const data = (await res.json().catch(() => null)) as { enabled?: boolean } | null;
  return data?.enabled === true;
}

/** Record that a notification tap opened the app. */
export async function reportPushOpened(sendId: string): Promise<void> {
  await fetch("/api/push/opened", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sendId }),
  }).catch(() => {});
}

export function primerDismissCount(): number {
  try {
    return Number(localStorage.getItem(PRIMER_DISMISS_KEY) ?? "0") || 0;
  } catch {
    return 0;
  }
}

export function recordPrimerDismiss(): void {
  try {
    localStorage.setItem(PRIMER_DISMISS_KEY, String(primerDismissCount() + 1));
  } catch {
    /* storage unavailable */
  }
}

// ---------------------------------------------------------------- D40

const HEARTBEAT_KEY = "spritz:push:heartbeat-at";
const HEARTBEAT_EVERY_MS = 30 * 60 * 1000;

/**
 * Tell the server the app is open and which time zone it's in. Throttled
 * to once every 30 minutes per device. The hourly job sends at local
 * times and reads "last active" from this. Native only; silent on failure.
 */
export async function sendHeartbeat(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const last = Number(localStorage.getItem(HEARTBEAT_KEY) ?? "0") || 0;
    if (Date.now() - last < HEARTBEAT_EVERY_MS) return;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const res = await fetch("/api/push/heartbeat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tz }),
    });
    // Signed out = 401: try again next time rather than waiting 30 minutes.
    if (res.ok) localStorage.setItem(HEARTBEAT_KEY, String(Date.now()));
  } catch {
    /* offline or storage unavailable */
  }
}

/** Per-category switches. Defaults if the request fails. */
export async function getPushPrefs(): Promise<PushPrefs> {
  try {
    const res = await fetch("/api/push/prefs", { cache: "no-store" });
    if (!res.ok) return { ...PUSH_PREF_DEFAULTS };
    const data = (await res.json()) as { prefs?: PushPrefs };
    return data.prefs ?? { ...PUSH_PREF_DEFAULTS };
  } catch {
    return { ...PUSH_PREF_DEFAULTS };
  }
}

export async function setPushPref(key: PushPrefKey, on: boolean): Promise<PushPrefs | null> {
  try {
    const res = await fetch("/api/push/prefs", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key, on }),
    });
    if (!res.ok) return null;
    return ((await res.json()) as { prefs: PushPrefs }).prefs;
  } catch {
    return null;
  }
}

/** Dismiss counters for the D40 offers, one key each. */
export function offerDismissCount(key: string): number {
  try {
    return Number(localStorage.getItem(key) ?? "0") || 0;
  } catch {
    return 0;
  }
}

export function recordOfferDismiss(key: string): void {
  try {
    localStorage.setItem(key, String(offerDismissCount(key) + 1));
  } catch {
    /* storage unavailable */
  }
}

"use client";

// Notifications on the Account page. Native shell only; renders nothing on
// the web, where there is nothing to toggle.
//
// Two layers (D40):
//   - the master switch: this phone gets notifications at all. Two sources
//     of truth, shown honestly: the OS permission and the server's flag (an
//     enabled token exists). Off = tell the server to stop; the OS
//     permission is left alone so turning it back on needs no trip to
//     Settings. If the OS permission is denied, the switch can't help and
//     the row says so.
//   - one row per category (lib/push-prefs.ts), shown while the master is
//     on. These write users.push_prefs; the jobs skip a switched-off
//     category at the next run. On Android each row is also a channel in
//     the system's own notification settings.

import { useEffect, useState } from "react";
import {
  disablePush,
  getPushPermission,
  getPushPrefs,
  isPushEnabledOnServer,
  requestPushAndRegister,
  resolvePushSupport,
  setPushPref,
  type PushPermission,
} from "@/lib/push";
import { nativePlatform } from "@/lib/native";
import { PUSH_CATEGORIES, type PushPrefKey, type PushPrefs } from "@/lib/push-prefs";

function Switch({
  on,
  label,
  disabled,
  onClick,
}: {
  on: boolean;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`relative shrink-0 w-11 h-6 rounded-full transition disabled:opacity-50 ${
        on ? "bg-emerald" : "bg-ink/20"
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-cream transition-transform ${
          on ? "translate-x-5" : ""
        }`}
      />
    </button>
  );
}

export function PushSettings() {
  const [native, setNative] = useState(false);
  const [permission, setPermission] = useState<PushPermission>("unavailable");
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [prefs, setPrefs] = useState<PushPrefs | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    // Hidden on the web and on Android builds that predate Firebase
    // (lib/push.ts ANDROID_MIN_PUSH_BUILD), where the toggle would crash.
    let cancelled = false;
    (async () => {
      if (!(await resolvePushSupport()) || cancelled) return;
      setNative(true);
      const [p, e, pr] = await Promise.all([getPushPermission(), isPushEnabledOnServer(), getPushPrefs()]);
      if (cancelled) return;
      setPermission(p);
      setEnabled(e);
      setPrefs(pr);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!native) return null;

  const on = permission === "granted" && enabled === true;
  const settingsName = nativePlatform() === "android" ? "Android Settings" : "iOS Settings";

  async function toggleMaster() {
    setBusy("master");
    try {
      if (on) {
        await disablePush();
        setEnabled(false);
      } else {
        const p = await requestPushAndRegister();
        setPermission(p);
        // The token lands via the bridge's registration listener a moment
        // later; reflect the intent now and let the next load confirm it.
        if (p === "granted") setEnabled(true);
      }
    } finally {
      setBusy(null);
    }
  }

  async function toggleCategory(key: PushPrefKey) {
    if (!prefs) return;
    const next = !prefs[key];
    setBusy(key);
    setPrefs({ ...prefs, [key]: next }); // optimistic
    const saved = await setPushPref(key, next);
    setPrefs(saved ?? prefs); // revert on failure
    setBusy(null);
  }

  return (
    <section className="mb-6">
      <p className="font-mono text-xs uppercase tracking-widest text-slate mb-3">
        Notifications
      </p>
      <div className="rounded-xl border border-ink/10 divide-y divide-ink/10">
        <div className="px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-ink">Allow notifications</p>
            <p className="text-xs text-slate mt-0.5">
              {permission === "denied"
                ? `Turned off in ${settingsName}. Enable notifications for Spritz there to turn this on.`
                : "Choose which ones below."}
            </p>
          </div>
          <Switch
            on={on}
            label="Allow notifications"
            disabled={busy !== null || permission === "denied" || enabled === null}
            onClick={toggleMaster}
          />
        </div>

        {on &&
          prefs &&
          PUSH_CATEGORIES.map((c) => (
            <div key={c.key} className="px-4 py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm text-ink">{c.label}</p>
                <p className="text-xs text-slate mt-0.5">{c.description}</p>
              </div>
              <Switch
                on={prefs[c.key]}
                label={c.label}
                disabled={busy !== null}
                onClick={() => toggleCategory(c.key)}
              />
            </div>
          ))}
      </div>
    </section>
  );
}

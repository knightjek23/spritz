"use client";

// "Want a nudge tomorrow morning?" (D40). Native shell only.
//
// Sits under "You're wearing X" on the home prompt, right after a log: the
// moment the person has just done the thing the reminder is for. Yes turns
// on the morning check-in (users.push_prefs.checkin) and, if the OS has
// never been asked, asks now. Already granted is fine too: the same call
// re-registers the device in case notifications were switched off in
// Account.
//
// Hidden when: the check-in is already on, the OS permission is denied
// (nothing this card can fix), or it was dismissed twice.

import { useEffect, useState } from "react";
import {
  getPushPermission,
  getPushPrefs,
  offerDismissCount,
  recordOfferDismiss,
  requestPushAndRegister,
  setPushPref,
} from "@/lib/push";
import { track } from "@/lib/analytics";

const DISMISS_KEY = "spritz:checkin-offer:dismissed";
const DISMISS_CAP = 2;

type State = "hidden" | "offer" | "asking" | "done";

export function CheckinOffer() {
  const [state, setState] = useState<State>("hidden");

  useEffect(() => {
    if (offerDismissCount(DISMISS_KEY) >= DISMISS_CAP) return;
    let cancelled = false;
    (async () => {
      const p = await getPushPermission();
      if (p === "unavailable" || p === "denied") return;
      const prefs = await getPushPrefs();
      if (!cancelled && !prefs.checkin) setState("offer");
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (state === "hidden") return null;

  if (state === "done") {
    return (
      <p role="status" className="mt-3 text-xs text-slate">
        You&apos;re set. We&apos;ll check in at 8am, only on days you haven&apos;t logged.
      </p>
    );
  }

  async function onYes() {
    setState("asking");
    const p = await requestPushAndRegister();
    if (p !== "granted") {
      track("push_offer_answered", { offer: "checkin", answer: "os_declined" });
      setState("hidden");
      return;
    }
    const saved = await setPushPref("checkin", true);
    track("push_offer_answered", { offer: "checkin", answer: "yes" });
    setState(saved?.checkin ? "done" : "hidden");
    if (saved?.checkin) setTimeout(() => setState("hidden"), 4000);
  }

  function onNotNow() {
    recordOfferDismiss(DISMISS_KEY);
    track("push_offer_answered", { offer: "checkin", answer: "not_now" });
    setState("hidden");
  }

  return (
    <div role="region" aria-label="Morning reminder offer" className="mt-4 border border-ink/10 bg-paper px-4 py-4">
      <p className="font-display text-lg leading-snug">Want a nudge tomorrow morning?</p>
      <p className="mt-1 text-sm text-slate leading-relaxed">
        One notification at 8am, only on days you haven&apos;t logged yet.
      </p>
      <div className="mt-4 flex gap-3">
        <button
          type="button"
          onClick={onYes}
          disabled={state === "asking"}
          className="h-10 px-4 bg-emerald text-cream text-sm disabled:opacity-60"
          data-no-longpress
        >
          {state === "asking" ? "Setting up…" : "Yes, remind me"}
        </button>
        <button
          type="button"
          onClick={onNotNow}
          disabled={state === "asking"}
          className="h-10 px-4 text-sm text-slate"
          data-no-longpress
        >
          Not now
        </button>
      </div>
    </div>
  );
}

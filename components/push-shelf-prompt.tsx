"use client";

// "Want picks based on your shelf?" (D40). Native shell only.
//
// A bottom sheet after a shelf add, for someone the OS has never asked
// about notifications. It's the second place (after the post-scan primer)
// where asking makes sense: they've just told us something about their
// taste, and the promise is picks built from it.
//
// Never stacks with "How did you hear about Spritz?" (AcquisitionPrompt
// listens to the same event): this one waits until that question has been
// answered or skipped, so in practice it comes on a later add. Not on
// /welcome. Two "Not now"s and it stops; the Account switch stays.
// Mounted once from app/layout.tsx; portaled to <body> for the same reason
// as AcquisitionPrompt.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import { acquisitionAsked, onShelfAdd } from "@/lib/acquisition";
import {
  getPushPermission,
  offerDismissCount,
  recordOfferDismiss,
  requestPushAndRegister,
} from "@/lib/push";
import { track } from "@/lib/analytics";

const DISMISS_KEY = "spritz:shelf-push-offer:dismissed";
const DISMISS_CAP = 2;
// Let the save confirmation land before the sheet comes up.
const OPEN_DELAY_MS = 900;

export function PushShelfPrompt() {
  const { isLoaded, isSignedIn, user } = useUser();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || pathname === "/welcome") return;
    let timer: number | null = null;
    const off = onShelfAdd(() => {
      if (timer !== null || offerDismissCount(DISMISS_KEY) >= DISMISS_CAP) return;
      if (!acquisitionAsked(user)) return;
      getPushPermission()
        .then((p) => {
          if (p === "prompt") timer = window.setTimeout(() => setOpen(true), OPEN_DELAY_MS);
        })
        .catch(() => {});
    });
    return () => {
      off();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [isLoaded, isSignedIn, user, pathname]);

  if (!open) return null;

  async function onYes() {
    setAsking(true);
    const p = await requestPushAndRegister();
    track("push_offer_answered", { offer: "shelf_add", answer: p === "granted" ? "yes" : "os_declined" });
    setOpen(false);
  }

  function onNotNow() {
    recordOfferDismiss(DISMISS_KEY);
    track("push_offer_answered", { offer: "shelf_add", answer: "not_now" });
    setOpen(false);
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex flex-col justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Notification offer"
      data-no-longpress
    >
      <div className="absolute inset-0 bg-ink/45" aria-hidden onClick={onNotNow} />
      <div
        className="relative bg-cream px-6 pt-6 shadow-[0_-12px_40px_rgba(26,26,26,0.18)]"
        style={{ paddingBottom: "calc(var(--safe-bottom) + 16px)" }}
      >
        <div className="mx-auto max-w-md">
          <p className="font-display text-2xl leading-tight">Want picks based on your shelf?</p>
          <p className="mt-2 text-sm text-slate leading-relaxed">
            We&apos;ll send the odd one that fits what you own. Never more than one a day, and you can
            turn them off in Account.
          </p>
          <div className="mt-5 flex gap-3">
            <button
              type="button"
              onClick={onYes}
              disabled={asking}
              className="h-11 px-5 bg-emerald text-cream text-sm disabled:opacity-60"
            >
              {asking ? "Asking…" : "Yes, send picks"}
            </button>
            <button type="button" onClick={onNotNow} disabled={asking} className="h-11 px-4 text-sm text-slate">
              Not now
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

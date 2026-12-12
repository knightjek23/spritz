"use client";

// The one-time gender question for accounts that already exist (D46).
//
// A bottom sheet, a few seconds after a signed-in person opens Spritz, for
// any account that has not been asked. "Asked" lives on the account
// (users.gender_asked_at), so it is once per person, not once per device;
// a flag on the device just saves the round trip afterwards.
//
// Closing the sheet (the X, the backdrop, Escape) counts as "Prefer not to
// say": it is recorded as asked and never comes back. The answer can be
// set later under Account.
//
// It waits its turn:
//   - never on the pages a paywall never opens on (sign-in, sign-up,
//     /welcome, /scan, pricing, legal, support); it tries again on the
//     next page
//   - never over another sheet, and not in a session where the Pro sheet
//     has already shown; it tries again next session
//   - not while the launch screen is up
// New accounts are asked on /welcome instead, so they never see this.
//
// It opens only when the server says asked === false. A failed lookup
// (including before migration 0054 is applied) shows nothing.
//
// Mounted once from app/layout.tsx; portaled to <body> for the same reason
// as the other sheets (PageTransition's transform would trap position:fixed).

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import { track } from "@/lib/analytics";
import { isBlockedPath } from "@/lib/paywall-triggers";
import { loadPaywallState } from "@/lib/paywall-client";
import type { UserGenderState } from "@/lib/user-gender-shared";
import {
  GenderQuestion,
  genderAskedLocally,
  markGenderAskedLocally,
  saveGender,
} from "@/components/gender-question";

// Long enough for the launch screen to clear and the page to settle.
const OPEN_DELAY_MS = 3000;
const TOAST_MS = 3500;

function anotherSheetIsOpen(): boolean {
  return document.querySelector('[role="dialog"][aria-modal="true"], .pro-intro') !== null;
}

function paywallShownThisSession(): boolean {
  try {
    const s = loadPaywallState();
    return s.lastShownSession !== null && s.lastShownSession === s.sessions;
  } catch {
    return false;
  }
}

export function GenderPrompt() {
  const { isLoaded, isSignedIn, user } = useUser();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState(false);
  // Decided for this page load: asked already, shown, or waiting for the
  // next session. Until then each new page gets another try.
  const settled = useRef(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !userId || settled.current) return;
    if (isBlockedPath(pathname ?? "")) return;
    if (genderAskedLocally(userId)) {
      settled.current = true;
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled || settled.current) return;
      if (document.documentElement.classList.contains("launching")) return;
      if (anotherSheetIsOpen() || paywallShownThisSession()) {
        settled.current = true;
        return;
      }
      fetch("/api/account/gender")
        .then((r) => (r.ok ? (r.json() as Promise<UserGenderState>) : Promise.reject(new Error(String(r.status)))))
        .then((state) => {
          if (state.asked) {
            settled.current = true;
            markGenderAskedLocally(userId);
            return;
          }
          // Moved to another page, or a sheet opened, while we were asking.
          if (cancelled || anotherSheetIsOpen()) return;
          settled.current = true;
          setOpen(true);
          track("gender_prompt_shown", { where: "sheet" });
        })
        .catch(() => {
          // Offline or the lookup failed: say nothing, try another time.
        });
    }, OPEN_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isLoaded, isSignedIn, userId, pathname]);

  // Escape closes, and focus moves into the sheet when it opens.
  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") dismiss();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // dismiss only reads refs and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(false), TOAST_MS);
    return () => window.clearTimeout(t);
  }, [toast]);

  function dismiss() {
    setOpen(false);
    // Once means once: remembered here even if the save below fails.
    markGenderAskedLocally(userId);
    void saveGender(null, "sheet", "closed");
  }

  if (!open && !toast) return null;

  return createPortal(
    <>
      {open && (
        <div
          className="fixed inset-0 z-[70] flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="One quick question"
          data-no-longpress
        >
          <div className="absolute inset-0 bg-ink/45" aria-hidden onClick={dismiss} />
          <div
            ref={panelRef}
            tabIndex={-1}
            className="relative bg-cream px-6 pt-6 shadow-[0_-12px_40px_rgba(26,26,26,0.18)] focus:outline-none"
            style={{ paddingBottom: "calc(var(--safe-bottom) + 16px)" }}
          >
            <div className="mx-auto max-w-md">
              <div className="flex items-start justify-between gap-4 mb-2">
                <p className="font-mono text-xs uppercase tracking-widest text-slate pt-1">One quick question</p>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={dismiss}
                  className="-mt-2 -mr-2 w-11 h-11 inline-flex items-center justify-center text-slate hover:text-ink transition"
                >
                  <svg viewBox="0 0 16 16" fill="none" className="w-4 h-4" aria-hidden>
                    <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                  </svg>
                </button>
              </div>
              <GenderQuestion
                where="sheet"
                clerkUserId={userId}
                onDone={(g) => {
                  setOpen(false);
                  if (g) setToast(true);
                }}
              />
            </div>
          </div>
        </div>
      )}
      {toast && (
        <div
          role="status"
          className="fixed left-1/2 -translate-x-1/2 z-[70] px-4 py-2 text-sm bg-cream text-ink border border-ink/10 shadow-lg whitespace-nowrap"
          style={{ top: "calc(var(--safe-top) + 16px)" }}
        >
          Saved. Change it any time in Account.
        </div>
      )}
    </>,
    document.body,
  );
}

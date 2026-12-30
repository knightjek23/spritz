"use client";

// Home banner for the New Year price. Shows only when this person would
// really be charged it and isn't Pro. Dismissing hides it; it returns once
// for the last two days (lib/sale.ts), then stays gone.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useUser } from "@clerk/nextjs";
import { rememberPaywallTrigger, track } from "@/lib/analytics";
import { SALE, bannerDue, saleCopy } from "@/lib/sale";
import { useSale } from "@/lib/sale-client";

const KEY = `spritz:sale:${SALE.id}:dismissed`;
/** On the banner events: "button" since Dec 29, 2026. Earlier ones have no style
 *  (a small "See Pro" link: 27 people saw it, none tapped). */
const STYLE = "button";

function dismissedAt(): number | null {
  try {
    const n = Number(localStorage.getItem(KEY));
    return n > 0 ? n : null;
  } catch {
    return null;
  }
}

/** The account already confirmed not to be Pro, so coming back to Home shows
 *  the banner at once instead of pushing the page down a moment later. */
let clearedFor: string | null = null;

export function SaleBanner() {
  const { user } = useUser();
  const { shown, promo, testerNote } = useSale();
  const userId = user?.id ?? null;
  const [show, setShow] = useState(
    () => userId !== null && clearedFor === userId && bannerDue(dismissedAt()),
  );
  const seen = useRef(false);

  useEffect(() => {
    if (!promo || !userId || !bannerDue(dismissedAt())) {
      setShow(false);
      return;
    }
    if (clearedFor === userId) {
      setShow(true);
      return;
    }
    setShow(false);
    let live = true;
    // Clerk's plan label is missing on comped accounts, so ask the server
    // (Supabase, the source of truth) before pitching anyone.
    fetch("/api/trial")
      .then((r) => (r.ok ? r.json() : { pro: true }))
      .then((j: { pro?: boolean }) => {
        if (!live || j.pro) return;
        clearedFor = userId;
        setShow(true);
        if (!seen.current) {
          seen.current = true;
          track("sale_banner_shown", { sale_id: SALE.id, style: STYLE });
        }
      })
      .catch(() => {
        /* offline: no banner */
      });
    return () => {
      live = false;
    };
  }, [promo, userId]);

  if (testerNote && !shown) {
    return <p className="mb-6 bg-brass/25 p-4 text-left text-sm text-ink leading-relaxed">{testerNote}</p>;
  }
  if (!show || !promo || !shown) return null;

  function dismiss() {
    track("sale_banner_dismissed", { sale_id: SALE.id, style: STYLE });
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {
      /* storage blocked: hidden until the next load */
    }
    setShow(false);
  }

  return (
    <section aria-label={saleCopy.tag} className="relative w-full text-left mb-6 bg-brass/25 p-4">
      <h2 className="font-display text-xl leading-tight mb-1 pr-8">New Year price on Pro.</h2>
      <p className="text-sm text-ink leading-relaxed">{saleCopy.banner(shown)}</p>
      {testerNote && <p className="mt-2 text-xs text-slate leading-relaxed">{testerNote}</p>}
      <Link
        href="/pricing?plan=annual"
        onClick={() => {
          track("sale_banner_tapped", { sale_id: SALE.id, style: STYLE });
          rememberPaywallTrigger("sale_banner");
        }}
        className="mt-4 flex w-full items-center justify-center min-h-12 px-4 py-2 bg-emerald text-cream text-center text-base font-medium hover:bg-emerald/90 transition"
      >
        {saleCopy.bannerCta(shown)}
      </Link>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss"
        className="absolute top-0 right-0 w-11 h-11 flex items-center justify-center text-ink/60 hover:text-ink transition"
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
          <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      </button>
    </section>
  );
}

/** One line for the free plan card on /account. */
export function SaleAccountLine() {
  const { shown, promo } = useSale();
  if (!promo || !shown) return null;
  return <p className="mb-4 text-sm text-ink leading-relaxed">{saleCopy.account(shown)}</p>;
}

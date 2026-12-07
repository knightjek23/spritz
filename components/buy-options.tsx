"use client";

// The Buy CTA on the fragrance page.
//
// Design approved 2026-12-07 (price + retailer on the button):
//   - The solid button always links straight out to the cheapest offer and
//     says what the tap gets you: "Buy from $62 / at FragranceNet".
//   - Up to two more retailers sit underneath as text links
//     ("Also at Perfumania $68 · FragranceShop $71"). There is no expand
//     step any more: the old first tap revealed nothing and wasn't tracked.
//   - An offer with no price, or the constructed fallback link, reads
//     "Check price / at <retailer>".
//   - "Paid link" sits next to the links (FTC: disclosure beside the link).
//
// Offers arrive cheapest-first from the server query. The feed stores one
// price per retailer and no bottle size, hence "from". Prices go stale
// between refreshes, so the retailer's own page stays authoritative.

import { useEffect, useRef } from "react";
import { logBuyTap } from "@/lib/buy-tap";
import { track } from "@/lib/analytics";

export interface BuyOffer {
  retailer: string;
  /** Click-logging redirect for this offer (/api/buy/[id]?retailer=...).
   *  Every outbound link goes through it so the click is recorded. */
  productUrl: string;
  price: number | null;
  currency: string;
  /** Where the tap lands: the retailer's product page, or its search
   *  results (FragranceNet without a verified direct link, and the fallback). */
  landing?: "product" | "search";
}

/** How many extra retailers show under the main button. */
const MAX_SECONDARY = 2;

function formatPrice(price: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
      // Whole dollars unless the cents matter.
      minimumFractionDigits: Number.isInteger(price) ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(price);
  } catch {
    return `$${price}`;
  }
}

export function BuyOptions({
  offers,
  /** Used when there are no feed offers at all: the constructed affiliate
   *  link, so the CTA never disappears. */
  fallbackUrl,
  /** Where the fallback link lands (lib/affiliate.ts pickRetailer). */
  fallbackRetailer = "FragranceNet",
  /** For the buy_cta_viewed event. */
  fragranceId,
}: {
  offers: BuyOffer[];
  fallbackUrl?: string | null;
  fallbackRetailer?: string;
  fragranceId?: string;
}) {
  const primary: BuyOffer | null =
    offers[0] ??
    (fallbackUrl
      ? { retailer: fallbackRetailer, productUrl: fallbackUrl, price: null, currency: "USD", landing: "search" }
      : null);
  const secondary = offers.slice(1, 1 + MAX_SECONDARY);

  const primaryRetailer = primary?.retailer ?? null;
  const primaryPrice = primary?.price ?? null;
  const offerCount = offers.length;

  // buy_cta_viewed: once per page view, when the button is actually on
  // screen, so tap rate is per impression rather than per page load.
  const ref = useRef<HTMLDivElement>(null);
  const seen = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen.current || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (seen.current || !entries.some((e) => e.isIntersecting)) return;
        seen.current = true;
        io.disconnect();
        track("buy_cta_viewed", {
          fragrance_id: fragranceId ?? null,
          retailer: primaryRetailer,
          price_shown: primaryPrice,
          offer_count: offerCount,
        });
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [fragranceId, primaryRetailer, primaryPrice, offerCount]);

  // No offers and no fallback: render nothing rather than a dead button.
  if (!primary) return null;

  return (
    <div ref={ref} className="space-y-2">
      <a
        href={primary.productUrl}
        onClick={() =>
          logBuyTap(primary.productUrl, "buy_button", {
            position: "primary",
            landing: primary.landing ?? "product",
            price_shown: primary.price,
            offer_count: offerCount,
          })
        }
        target="_blank"
        rel="noopener noreferrer sponsored"
        // Opt out of NativeTouchLinks. It strips href on touchstart to stop
        // iOS link previews, and iOS treats that DOM change as a hover:
        // the first tap is swallowed and the user has to tap twice. A buy
        // link has no preview worth suppressing.
        data-no-longpress
        className="block w-full text-center bg-emerald text-cream py-2 rounded-md hover:bg-emerald/90 transition"
      >
        <span className="block font-medium">
          {primary.price != null
            ? `Buy from ${formatPrice(primary.price, primary.currency)}`
            : "Check price"}
        </span>
        <span className="block text-sm text-cream/80">at {primary.retailer}</span>
      </a>

      {secondary.length > 0 && (
        <p className="text-center text-sm text-slate">
          Also at{" "}
          {secondary.map((o, i) => (
            <span key={o.retailer}>
              {i > 0 && <span aria-hidden="true"> · </span>}
              <a
                href={o.productUrl}
                onClick={() =>
                  logBuyTap(o.productUrl, "buy_options", {
                    position: "secondary",
                    landing: o.landing ?? "product",
                    price_shown: o.price,
                    offer_count: offerCount,
                  })
                }
                target="_blank"
                rel="noopener noreferrer sponsored"
                data-no-longpress
                className="inline-block py-2 text-ink underline underline-offset-2 hover:text-emerald transition"
              >
                {o.retailer}
                {o.price != null ? ` ${formatPrice(o.price, o.currency)}` : ""}
              </a>
            </span>
          ))}
        </p>
      )}

      <p className="text-center font-mono text-[10px] uppercase tracking-widest text-slate">
        Paid link. Prices update periodically.
      </p>
    </div>
  );
}

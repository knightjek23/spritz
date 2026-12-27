"use client";

// What a component needs to know about the sale.
//
//   annual  the first-year price this person would really be charged for
//           Annual, or null when they'd pay the regular price
//   promo   whether to promote it (banner, gate lines, tags)
//   iphone  the free trial and the first-year price share one allowance there
//
// Everything is null/false until mounted, so server and first client render
// agree and the apps never flash a dollar price from the website.

import { useEffect, useState } from "react";
import { useUser } from "@clerk/nextjs";
import { isNativeApp, nativePlatform } from "@/lib/native";
import { useStorePrices } from "@/lib/native/store-prices";
import { SALE, isSaleLive, isSaleTester, type AnnualOffer } from "@/lib/sale";

export interface SaleView {
  annual: AnnualOffer | null;
  /** What the banner, gate and account lines quote. Same as `annual`, except
   *  that a tester who can't have the offer sees them as a preview. */
  shown: AnnualOffer | null;
  promo: boolean;
  /** Testers only: why this phone shows the regular price. */
  testerNote: string | null;
  iphone: boolean;
  /** For analytics: the sale running for this person now, or null. */
  saleId: string | null;
}

const NONE: SaleView = { annual: null, shown: null, promo: false, testerNote: null, iphone: false, saleId: null };

// One lookup per person per page load, shared by every caller.
const webLookups = new Map<string, Promise<AnnualOffer | null>>();
function webOffer(userId: string | null): Promise<AnnualOffer | null> {
  const key = userId ?? "signed-out";
  let lookup = webLookups.get(key);
  if (!lookup) {
    lookup = fetch("/api/sale")
      .then((r) => (r.ok ? r.json() : {}))
      .then((j: { annual?: AnnualOffer | null }) => j.annual ?? null)
      .catch(() => null);
    webLookups.set(key, lookup);
  }
  return lookup;
}

/** True once any page has mounted: after that there is no server HTML to
 *  agree with, so later pages can show the sale from their first frame. */
let started = false;

export function useSale(): SaleView {
  const { isLoaded, user } = useUser();
  const prices = useStorePrices();
  const [mounted, setMounted] = useState(started);
  const [web, setWeb] = useState<AnnualOffer | null>(null);
  useEffect(() => {
    started = true;
    setMounted(true);
  }, []);

  const userId = user?.id ?? null;
  const email = user?.primaryEmailAddress?.emailAddress ?? null;

  useEffect(() => {
    setWeb(null);
    if (!isLoaded || isNativeApp()) return;
    if (!isSaleLive(email) || !(SALE.web || isSaleTester(email))) return;
    let live = true;
    webOffer(userId).then((o) => live && setWeb(o));
    return () => {
      live = false;
    };
  }, [isLoaded, userId, email]);

  if (!mounted || !isLoaded) return NONE;
  const native = isNativeApp();
  const annual = native ? (prices.status === "ready" ? prices.plans.annual.firstYear : null) : web;
  const live = isSaleLive(email);
  const pro = user?.publicMetadata?.plan === "pro";

  // Testers: preview the promotion on a phone that can't have the offer, and
  // say so. Prices and buttons still show what would really be charged.
  let shown = annual;
  let testerNote: string | null = null;
  if (native && live && !annual && isSaleTester(email) && prices.status === "ready") {
    const { storeOffer, priceString } = prices.plans.annual;
    const store = nativePlatform() === "android" ? "Google" : "Apple";
    shown = storeOffer;
    testerNote = storeOffer
      ? `Tester preview. This ${store} account can't get the offer (it has had a trial or subscription), so Pro costs ${priceString} here.`
      : `Tester note. ${store} hasn't sent the New Year price to this phone yet. Close and reopen the app later.`;
  }
  return {
    annual,
    shown,
    testerNote,
    promo: live && !pro && shown !== null,
    iphone: native && nativePlatform() === "ios",
    saleId: live ? SALE.id : null,
  };
}

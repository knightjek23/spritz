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
  promo: boolean;
  iphone: boolean;
  /** For analytics: the sale running for this person now, or null. */
  saleId: string | null;
}

const NONE: SaleView = { annual: null, promo: false, iphone: false, saleId: null };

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

export function useSale(): SaleView {
  const { isLoaded, user } = useUser();
  const prices = useStorePrices();
  const [mounted, setMounted] = useState(false);
  const [web, setWeb] = useState<AnnualOffer | null>(null);
  useEffect(() => setMounted(true), []);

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
  return {
    annual,
    promo: live && !pro && annual !== null,
    iphone: native && nativePlatform() === "ios",
    saleId: live ? SALE.id : null,
  };
}

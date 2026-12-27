import "server-only";

// The website's first-year price, decided on the server. GET /api/sale shows
// it and POST /api/stripe/checkout charges it, both through this one
// function, so the page can't promise a price checkout won't honour.

import { SALE, isSaleLive, isSaleTester, type AnnualOffer } from "@/lib/sale";
import { WEB_PRICES } from "@/lib/trial";

/** Not offered in the UK: its new subscription rules start mid-sale (Jan 1, 2027). */
const EXCLUDED_COUNTRIES = new Set(["GB"]);

export interface WebSale {
  /** Stripe coupon: $10 off, once. Set in Vercel. */
  coupon: string;
  offer: AnnualOffer;
}

export function webSale(
  headers: Headers,
  who: { email: string | null | undefined; pro: boolean },
): WebSale | null {
  const coupon = process.env.STRIPE_SALE_COUPON_ANNUAL;
  if (!coupon || who.pro) return null;
  if (!SALE.web && !isSaleTester(who.email)) return null;
  if (!isSaleLive(who.email)) return null;
  if (EXCLUDED_COUNTRIES.has(headers.get("x-vercel-ip-country") ?? "")) return null;
  return { coupon, offer: { first: SALE.webFirstYear, regular: WEB_PRICES.annual } };
}

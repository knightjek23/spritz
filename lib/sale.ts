// The New Year sale: Annual at a lower price for the first year, then the
// regular price. Plan: reports/New Year sale gameplan.md.
//
// Two separate things, on purpose:
//   - The PROMOTION (banner, gate lines, tags) is controlled here, by the
//     switch and the dates.
//   - The PRICE on the Annual plan always follows whatever will really be
//     charged: the store's own offer in the apps, the server's answer on the
//     web. It ignores the switch, so the screen matches the payment sheet
//     even while the store offers are being turned on or off.
//
// Safe to import anywhere (no server or browser code).

import { testerArm } from "@/lib/paywall-triggers";

export const SALE = {
  id: "ny27",
  /** The switch. On since Dec 27, 2026: the promotion starts by itself at
   *  startsAt. Set to false and deploy to stop it early. */
  on: true,
  /** The website joins only once Stripe's renewal reminder emails are on. */
  web: false,
  /** Midnight Pacific, Monday December 28, 2026. */
  startsAt: "2026-12-28T08:00:00Z",
  /** The end of Sunday January 10, 2027 in Hawaii, the last US state to get there. */
  endsAt: "2027-01-11T10:00:00Z",
  /** A dismissed banner comes back once from here: Saturday January 9, Pacific. */
  lastCallAt: "2027-01-09T08:00:00Z",
  endsLabel: "January 10",
  endsLabelLong: "Sunday, January 10",
  /** Website only (Stripe, USD). Inside the apps, only the store's price is ever shown. */
  webFirstYear: "$19.99",
} as const;

/** What someone pays for Annual when there is a first-year price. */
export interface AnnualOffer {
  /** First-year price, as it will be charged: "$19.99". */
  first: string;
  /** The price it renews at: "$29.99". */
  regular: string;
}

/**
 * A "+paywalla" / "+paywallb" tester account sees the sale before it is
 * switched on, to check it on a real phone. Never after the end.
 */
export function isSaleTester(email: string | null | undefined): boolean {
  return testerArm(email) !== null;
}

/** Is the promotion showing for this person now? */
export function isSaleLive(
  email?: string | null,
  now = Date.now(),
  sale: { on: boolean; startsAt: string; endsAt: string } = SALE,
): boolean {
  if (now >= Date.parse(sale.endsAt)) return false;
  if (isSaleTester(email)) return true;
  return sale.on && now >= Date.parse(sale.startsAt);
}

/** Should the banner show, given when it was last dismissed (ms), if ever? */
export function bannerDue(dismissedAt: number | null, now = Date.now()): boolean {
  if (dismissedAt === null) return true;
  const lastCall = Date.parse(SALE.lastCallAt);
  return now >= lastCall && dismissedAt < lastCall;
}

/** Every sentence about the offer, so the terms read the same everywhere. */
export const saleCopy = {
  tag: "New Year price",
  /** Plan card and account: "$19.99 today for your first year, then $29.99/year". */
  terms: (o: AnnualOffer) => `${o.first} today for your first year, then ${o.regular}/year`,
  cta: (o: AnnualOffer) => `Start Pro for ${o.first}`,
  underCta: (o: AnnualOffer) => `Then ${o.regular}/year from year two. Cancel anytime.`,
  gate: (o: AnnualOffer) =>
    `Or get Annual for ${o.first} your first year, then ${o.regular}/year. Until ${SALE.endsLabel}.`,
  banner: (o: AnnualOffer) =>
    `${o.first} for your first year, then ${o.regular}/year. Ends ${SALE.endsLabelLong}.`,
  /** Home banner button. The renewal price sits right above it in `banner`. */
  bannerCta: (o: AnnualOffer) => `Get your first year for ${o.first}`,
  account: (o: AnnualOffer) =>
    `New Year price until ${SALE.endsLabel}: ${o.first} for your first year, then ${o.regular}/year.`,
  /** iPhone only: Apple gives one intro offer per person across both plans. */
  trialNote: "Starting the free trial uses up your New Year price on Annual.",
};

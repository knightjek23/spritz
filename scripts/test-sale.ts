// npm run test:sale. The sale's dates, switch, audience and price reading.

import assert from "node:assert/strict";
import { SALE, bannerDue, isSaleLive, saleCopy } from "../lib/sale";
import { firstYearOffer } from "../lib/native/purchases";

const at = (iso: string) => Date.parse(iso);
const on = { ...SALE, on: true };
let n = 0;
const check = (name: string, got: unknown, want: unknown) => {
  assert.deepEqual(got, want, name);
  n++;
};

// Switch and window
check("switch is on for launch", SALE.on, true);
check("off means off", isSaleLive(null, at("2026-12-30T12:00:00Z"), { ...SALE, on: false }), false);
check("before start", isSaleLive(null, at("2026-12-28T07:59:59Z"), on), false);
check("at start", isSaleLive(null, at("2026-12-28T08:00:00Z"), on), true);
check("Jan 10, 11:59pm Pacific", isSaleLive(null, at("2027-01-11T07:59:00Z"), on), true);
check("Jan 11 in Hawaii", isSaleLive(null, at("2027-01-11T10:00:00Z"), on), false);
// Testers
check("tester sees it early", isSaleLive("me+paywallb@x.com", at("2026-12-26T12:00:00Z"), { ...SALE, on: false }), true);
check("tester never after the end", isSaleLive("me+paywallb@x.com", at("2027-01-12T00:00:00Z"), on), false);
check("normal address is no tester", isSaleLive("me@x.com", at("2026-12-26T12:00:00Z"), { ...SALE, on: false }), false);
// Banner
check("never dismissed", bannerDue(null, at("2026-12-29T00:00:00Z")), true);
check("dismissed, before last call", bannerDue(at("2026-12-29T00:00:00Z"), at("2027-01-08T12:00:00Z")), false);
check("dismissed early, last call", bannerDue(at("2026-12-29T00:00:00Z"), at("2027-01-09T09:00:00Z")), true);
check("dismissed again at last call", bannerDue(at("2027-01-09T09:00:00Z"), at("2027-01-10T09:00:00Z")), false);

// iPhone: a paid first year counts; a free trial and other lengths don't
type P = Parameters<typeof firstYearOffer>[0];
const ios = (intro: object | null) =>
  ({ price: 29.99, priceString: "$29.99", introPrice: intro, defaultOption: null }) as unknown as P;
const year = { price: 19.99, priceString: "$19.99", cycles: 1, period: "P1Y", periodUnit: "YEAR", periodNumberOfUnits: 1 };
check("ios offer", firstYearOffer(ios(year), "ios"), { first: "$19.99", regular: "$29.99" });
check("ios none", firstYearOffer(ios(null), "ios"), null);
check("ios free trial", firstYearOffer(ios({ ...year, price: 0 }), "ios"), null);
check("ios one month", firstYearOffer(ios({ ...year, periodUnit: "MONTH" }), "ios"), null);

// Android
const phase = (micros: number, formatted: string, unit = "YEAR", value = 1, cycles: number | null = 1) => ({
  billingPeriod: { unit, value, iso8601: "" },
  billingCycleCount: cycles,
  price: { amountMicros: micros, formatted, currencyCode: "USD" },
});
const full = phase(29_990_000, "$29.99", "YEAR", 1, null);
const play = (intro: object | null) =>
  ({ price: 19.99, priceString: "$19.99", introPrice: null, defaultOption: { introPhase: intro, fullPricePhase: full } }) as unknown as P;
check("play offer", firstYearOffer(play(phase(19_990_000, "$19.99")), "android"), { first: "$19.99", regular: "$29.99" });
check("play none", firstYearOffer(play(null), "android"), null);
check("play base plan reported as intro", firstYearOffer(play(full), "android"), null);

// The renewal price is in every sentence that quotes the first year
const o = { first: "$19.99", regular: "$29.99" };
for (const k of ["terms", "gate", "banner", "account"] as const) check(k, saleCopy[k](o).includes("then $29.99/year"), true);
check("under the button", saleCopy.underCta(o).includes("$29.99/year"), true);

console.log(`sale: ${n} checks passed`);

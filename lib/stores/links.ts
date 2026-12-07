// Outbound links for a store row in "Find it nearby" (D42). Pure.

import { retailerByKey, retailerNameKey } from "./retailers";

export interface StoreForLinks {
  retailer: string;
  address: string;
  city: string;
  state: string | null;
  postal_code: string | null;
}

/** "Sephora, 3333 Bristol St, Costa Mesa, CA 92626". Leading with the
 *  retailer lets the maps app land on the store's own listing rather than
 *  a bare street address. */
export function destinationText(store: StoreForLinks): string {
  const name = retailerByKey(store.retailer)?.name;
  const region = [store.state, store.postal_code].filter(Boolean).join(" ");
  return [name, store.address, store.city, region].filter(Boolean).join(", ");
}

/** Directions in the device's maps app. Plain links: no API key, no cost.
 *  Apple Maps on iOS, Google Maps everywhere else. */
export function directionsUrl(store: StoreForLinks, platform: "ios" | "other"): string {
  const dest = encodeURIComponent(destinationText(store));
  return platform === "ios"
    ? `https://maps.apple.com/?daddr=${dest}`
    : `https://www.google.com/maps/dir/?api=1&destination=${dest}`;
}

export interface StockLink {
  url: string;
  /** True when the link is one of our retailer offers (logged, affiliate). */
  affiliate: boolean;
}

/** Where "Check stock" goes.
 *
 *  If we already hold an offer for this bottle at this retailer, use the
 *  click-logging redirect, exactly like the Buy options. Otherwise the
 *  retailer's own site search for the house and the bottle. Either way the
 *  retailer's page is what answers "is it in stock". Null when we hold no
 *  offer and the retailer has no confirmed search link. */
export function stockLink(args: {
  retailer: string;
  fragranceId: string;
  house: string;
  fragranceName: string;
  /** Retailer display names from fragrance_offers for this bottle. */
  offerRetailers: string[];
}): StockLink | null {
  const retailer = retailerByKey(args.retailer);
  if (!retailer) return null;

  const want = retailerNameKey(retailer.name);
  const offer = args.offerRetailers.find((name) => retailerNameKey(name) === want);
  if (offer) {
    return {
      url: `/api/buy/${args.fragranceId}?retailer=${encodeURIComponent(offer)}`,
      affiliate: true,
    };
  }

  // No confirmed site search for this retailer: no button, not a guess.
  if (!retailer.search) return null;

  // Skip the house when the bottle's name already starts with it
  // ("Dior Sauvage" by Dior), so the search is not "Dior Dior Sauvage".
  const name = args.fragranceName.trim();
  const house = args.house.trim();
  const query = name.toLowerCase().startsWith(house.toLowerCase()) ? name : `${house} ${name}`;
  return { url: retailer.search(query), affiliate: false };
}

/** tel: link for a store's phone, or null when there is nothing dialable.
 *  Keeps a leading + and the digits; drops spaces, dashes and brackets. */
export function telUrl(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "");
  return digits.replace(/\D/g, "").length >= 7 ? `tel:${digits}` : null;
}

/** "More fragrance shops nearby": a search in the device's maps app for
 *  perfume stores (spec section 12.3). Covers independents and chains we
 *  hold no data for.
 *
 *  No coordinates go in the link. After a location search it asks for
 *  "near me" and the maps app uses its own location permission; after a
 *  ZIP search it names the ZIP the person typed. */
export function moreShopsUrl(zip: string | null, platform: "ios" | "other"): string {
  const query = encodeURIComponent(zip ? `perfume store near ${zip}` : "perfume store near me");
  return platform === "ios"
    ? `https://maps.apple.com/?q=${query}`
    : `https://www.google.com/maps/search/?api=1&query=${query}`;
}

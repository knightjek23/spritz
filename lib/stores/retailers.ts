// The retailers "Find it nearby" knows about (D42).
//
// Pure data, no imports, so the page row (a client component), the route
// and the importers can all read it. Adding a retailer is: one entry here,
// an import run, and stockist rows that point at its key.
//
// A brand's own stores (Lush, Zara) are retailers here too: the house maps
// to its own shops with one stockist row, no research needed.
//
// `spider` is the All The Places collector that publishes the retailer's
// store list (https://data.alltheplaces.xyz/runs/latest/output/<spider>.geojson).
// `search` is the retailer's own site search, used for "Check stock" when
// we hold no offer for the bottle at that retailer.

export interface Retailer {
  /** Stable key stored in stores.retailer and house_stockists.retailer. */
  key: string;
  /** Name shown on the store row. */
  name: string;
  spider: string;
  /** Site search for "Check stock". Left out when the retailer's search
   *  link has not been confirmed: the row then shows Directions only,
   *  never a guessed link. */
  search?: (query: string) => string;
  /** Keep only features with this `brand` in the All The Places file. For
   *  collectors that publish several brands in one file (Abercrombie &
   *  Fitch ships with Abercrombie Kids). */
  brand?: string;
  /** Keep only features whose `name` is exactly this. For collectors that
   *  also list things inside or beside the store: Bloomingdale's file
   *  carries its outlets and in-store restaurants. */
  nameIs?: string;
}

const q = (s: string) => encodeURIComponent(s);

export const RETAILERS: Retailer[] = [
  {
    key: "sephora",
    name: "Sephora",
    spider: "sephora_us_ca",
    search: (s) => `https://www.sephora.com/search?keyword=${q(s)}`,
  },
  {
    key: "ulta",
    name: "Ulta Beauty",
    spider: "ulta_beauty_us",
    search: (s) => `https://www.ulta.com/search?search=${q(s)}`,
  },
  {
    key: "macys",
    name: "Macy's",
    spider: "macys",
    search: (s) => `https://www.macys.com/shop/search?keyword=${q(s)}`,
  },
  {
    key: "nordstrom",
    name: "Nordstrom",
    spider: "nordstrom",
    search: (s) => `https://www.nordstrom.com/sr?keyword=${q(s)}`,
  },
  {
    key: "bloomingdales",
    name: "Bloomingdale's",
    spider: "bloomingdales_us",
    nameIs: "Bloomingdale's",
    search: (s) => `https://www.bloomingdales.com/shop/search?keyword=${q(s)}`,
  },
  {
    key: "neiman_marcus",
    name: "Neiman Marcus",
    spider: "neiman_marcus_us",
    search: (s) => `https://www.neimanmarcus.com/search.jsp?q=${q(s)}`,
  },
  {
    key: "saks",
    name: "Saks Fifth Avenue",
    spider: "saks_fifth_avenue_us",
    search: (s) => `https://www.saksfifthavenue.com/search?q=${q(s)}`,
  },
  {
    key: "dillards",
    name: "Dillard's",
    spider: "dillards",
    search: (s) => `https://www.dillards.com/search-term/${q(s)}`,
  },
  {
    key: "belk",
    name: "Belk",
    spider: "belk",
    search: (s) => `https://www.belk.com/search/?q=${q(s)}`,
  },
  {
    key: "von_maur",
    name: "Von Maur",
    spider: "von_maur_us",
    search: (s) => `https://www.vonmaur.com/Results.aspx?md=s&search=${q(s)}`,
  },

  // Brand-owned stores (spec section 12.2). No `search` yet: none of these
  // site-search links has been confirmed to return results.
  { key: "bath_and_body_works", name: "Bath & Body Works", spider: "bath_and_body_works_us" },
  { key: "zara", name: "Zara", spider: "zara" },
  { key: "victorias_secret", name: "Victoria's Secret", spider: "victorias_secret" },
  { key: "lush", name: "Lush", spider: "lush" },
  {
    key: "abercrombie_and_fitch",
    name: "Abercrombie & Fitch",
    spider: "abercrombie_and_fitch",
    brand: "Abercrombie & Fitch",
  },
  { key: "hollister", name: "Hollister", spider: "hollister" },
  // Aesop's own stores are not here: the All The Places file for them has
  // been empty in every recent build. Aesop is still found through the
  // department stores that carry it.
];

const BY_KEY = new Map(RETAILERS.map((r) => [r.key, r]));

export function retailerByKey(key: string): Retailer | null {
  return BY_KEY.get(key) ?? null;
}

/** Loose name compare for matching an offer's retailer ("Macys", "macy's")
 *  to a store's retailer. Letters and digits only, lower case. */
export function retailerNameKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

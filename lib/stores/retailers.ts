// The retailers "Find it nearby" knows about (D42).
//
// Pure data, no imports, so the page row (a client component), the route
// and the importers can all read it. Adding a retailer is: one entry here,
// an import run, and stockist rows that point at its key.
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
  search: (query: string) => string;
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

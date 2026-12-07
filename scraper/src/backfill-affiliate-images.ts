// Backfill licensed bottle images from a retailer affiliate product feed.
//
// Affiliate networks (Rakuten Advertising, etc.) hand you a product feed
// once an advertiser approves you: a CSV/TSV with, per product, the
// name, brand, an IMAGE URL you're licensed to display, and a product
// URL. This script matches each catalog fragrance to a feed product by
// normalized brand + name and writes the feed's image URL into
// bottle_image_url.
//
// Safe by design: it only fills rows whose current image is empty or an
// unlicensed source (fimgs.net / our mirror bucket). It never overwrites
// an image that's already licensed. Resumable, and --dry shows exactly
// what it would do before touching the DB.
//
// Usage:
//   cd scraper
//   pnpm backfill:images --feed=./data/fragrancenet-feed.csv
//
// Flags:
//   --feed=PATH   REQUIRED. The affiliate product feed file (.csv / .tsv).
//   --dry         Parse + match + report only. No DB writes.
//   --limit=N     Cap catalog rows scanned (smoke test).
//
// Before the first real run: open your feed's header row and set
// FEED_COLUMNS below to match. Rakuten's spec uses names like
// "productname", "imageurl", "brand", but every advertiser's export
// differs, so confirm against your actual file.

import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

// ---- Column mapping: candidate header names, first match wins ----
// Pre-loaded with Awin's standard datafeed fields (merchant_image_url,
// product_name, brand_name, aw_deep_link) plus the common variants used by
// Rakuten, CJ, FlexOffers and Google-format feeds. Comparison ignores case
// and punctuation, so "Merchant Image URL" matches "merchant_image_url".
// If a feed uses something exotic, add it here.
const FEED_COLUMNS = {
  name: ["title", "product_name", "productname", "name", "product_short_description"],
  brand: ["brand", "brand_name", "manufacturer", "brandname", "merchant_name"],
  // Barcode. The single most valuable column in a foreign-language feed:
  // Douglas_DE and Flaconi ship German titles that the name matcher cannot
  // parse, but a GTIN is a GTIN. Awin calls this `ean`, Google Shopping and
  // CJ call it `gtin`, Rakuten's publisher feed calls it "Universal Product
  // Code". All of them are optional and none are validated by the network.
  ean: [
    "ean",
    "gtin",
    "product_gtin",
    "upc",
    "universal_product_code",
    "barcode",
    "ean13",
    "gtin13",
    "isbn",
  ],
  imageUrl: [
    "image_link", // Google Shopping spec — CJ feeds use this
    "merchant_image_url", // Awin standard
    "aw_image_url",
    "large_image",
    "imageurl",
    "image_url",
    "image",
    "largeimage",
    "imageurl_large",
    "additional_image_link",
  ],
  productUrl: ["link", "aw_deep_link", "merchant_deep_link", "linkurl", "producturl", "product_url", "url"],
  // Buy-CTA pricing. Google Shopping uses price / sale_price; Awin uses
  // search_price / store_price; Rakuten's converted CSV uses retail_price.
  price: ["price", "search_price", "retail_price", "regular_price", "listprice", "list_price"],
  salePrice: ["sale_price", "saleprice", "store_price", "discount_price", "current_price"],
  // Currency matters: Nicchia (an Italian retailer) prices in EUR, so
  // defaulting everything to USD would misprice the buy picker.
  currency: ["currency", "currency_code", "price_currency"],
};

// ---- Unlicensed sources we're replacing (mirror of lib/bottle-image) ----
// The leading class must include `/`. With the old `(^|\.)` this did NOT match
// `https://fimgs.net/...`, so every bare-domain fimgs row read as "already
// licensed" and was SKIPPED by this backfill — i.e. the rows that most needed a
// licensed image were the exact ones the feed refused to fill.
const BLOCKED_SOURCE_PATTERNS: RegExp[] = [
  /(^|[.\/])fimgs\.net\//i,
  /\/storage\/v1\/object\/public\/bottle-images\//i,
];
function isBlockedOrEmpty(url: string | null): boolean {
  if (!url) return true;
  return BLOCKED_SOURCE_PATTERNS.some((re) => re.test(url));
}

// ---- House-name normalization (inline; scraper is a separate package) ----
const HOUSE_ALIASES: Record<string, string> = {
  mfk: "maison francis kurkdjian",
  ysl: "yves saint laurent",
  tf: "tom ford",
  pdm: "parfums de marly",
  jpg: "jean paul gaultier",
  "d&g": "dolce gabbana",
  dg: "dolce gabbana",
  ck: "calvin klein",
  ga: "giorgio armani",
  armani: "giorgio armani",
  "viktor and rolf": "viktor rolf",
  "comme des garcons": "comme des garcons",
};
// Catalogs and retailer feeds disagree on house suffixes: the catalog says
// "Al Haramain Perfumes" / "Demeter Fragrance" / "Lattafa Perfumes" where
// the feed says "Al Haramain" / "Demeter" / "Lattafa". Strip these trailing
// descriptors so both sides converge. Only TRAILING words are removed, so
// "Parfums de Marly" (leading) is untouched.
const HOUSE_SUFFIXES = [
  "perfumes",
  "perfume",
  "fragrances",
  "fragrance",
  "parfums",
  "parfum",
  "cosmetics",
  "beauty",
  "official",
];

function stripHouseSuffix(collapsed: string): string {
  const words = collapsed.split(" ");
  // Never strip down to nothing (a house literally called "Perfume").
  while (words.length > 1 && HOUSE_SUFFIXES.includes(words[words.length - 1])) {
    words.pop();
  }
  return words.join(" ");
}

function normHouse(h: string): string {
  const key = collapse(h);
  const aliased = HOUSE_ALIASES[key];
  if (aliased) return collapse(aliased);
  return stripHouseSuffix(key);
}
// Feeds ship raw HTML entities ("Dolce &amp; Gabbana", "L&#39;Eau"), which
// would otherwise normalize to nonsense like "dolce amp gabbana" and never
// match the catalog's "Dolce & Gabbana".
function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/gi, "&")
    .replace(/&#0?39;|&apos;|&rsquo;|&lsquo;/gi, "'")
    .replace(/&quot;|&ldquo;|&rdquo;/gi, '"')
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)));
}

// Lowercase, decode entities, fold accents, drop punctuation and the
// word "and"/"&", collapse whitespace.
//
// Accent folding matters: the catalog stores "Hermès" and "Chloé" while
// retailer feeds write "Hermes" and "Chloe". NFD splits a letter from its
// diacritic so the combining marks can be stripped, leaving plain ASCII on
// both sides.
function collapse(s: string): string {
  return decodeEntities(s)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // strip combining diacritics
    .replace(/&/g, " ")
    .replace(/\band\b/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}
// Order-independent name key so "Born In Roma Donna" == "Donna Born in Roma".
function nameKey(s: string): string {
  return collapse(s).split(" ").filter(Boolean).sort().join(" ");
}
function matchKey(house: string, name: string): string {
  return `${normHouse(house)}::${nameKey(name)}`;
}

// Concentration terms describe the strength of the SAME fragrance, and the
// feed already strips them from its titles (they live after the " - " in
// the retailer's product name). Your catalog keeps them, so "Sauvage Eau de
// Parfum" never matches the feed's "Sauvage". Removing them lets those pair
// up.
//
// Deliberately NOT stripped: Intense, Extreme, Absolu, Elixir, Extrait,
// Sport, Noir and similar. Those denote genuinely different flankers with
// their own bottles, and matching them to the base fragrance would put the
// wrong photo on the page.
const CONCENTRATION_WORDS = new Set([
  "eau",
  "de",
  "parfum",
  "toilette",
  "cologne",
  "edp",
  "edt",
  "edc",
  "spray",
  "pour",
  "homme",
  "femme",
  "men",
  "women",
  "for",
]);

function looseNameKey(name: string): string {
  const words = collapse(name)
    .split(" ")
    .filter((w) => w && !CONCENTRATION_WORDS.has(w));
  return words.sort().join(" ");
}

function looseMatchKey(house: string, name: string): string {
  return `${normHouse(house)}::~${looseNameKey(name)}`;
}

/** Both lookup keys for an ALREADY-normalized house, so a bridged house
 *  (see bridgeHouse) can be substituted without re-normalizing. */
function keysFor(houseNorm: string, name: string): string[] {
  return [`${houseNorm}::${nameKey(name)}`, `${houseNorm}::~${looseNameKey(name)}`];
}

// ---- House tokens inside product names ----
//
// Retail feeds and the catalog disagree about whether the house belongs in
// the product name, and they disagree in BOTH directions:
//
//   feed    "Hot Couture By Givenchy"      catalog "Hot Couture"
//   feed    "Vetiver Guerlain"             catalog "Vetiver"
//   feed    "Flora"                        catalog "Flora by Gucci"
//   feed    "Al Haramain Gold Crystal"     catalog "Haramain Gold Crystal"
//
// Removing every house token (plus a stranded "by") from BOTH sides collapses
// all four cases onto one key. The result is only ever tried as a FALLBACK
// after the literal keys, and degenerate results are rejected, so a name that
// is nothing but house tokens ("Gucci By Gucci") can never match everything in
// its own house.
function deHouseName(name: string, house: string): string | null {
  const drop = new Set(normHouse(house).split(" "));
  drop.add("by");
  const words = collapse(name)
    .split(" ")
    .filter((w) => w && !drop.has(w));
  const out = words.join(" ");
  if (!out || out.length < 3) return null;
  if (words.every((w) => CONCENTRATION_WORDS.has(w))) return null;
  if (out === collapse(name)) return null; // nothing was removed
  return out;
}

// ---- House bridging ----
//
// The catalog and the feed name the same house differently far more often
// than an alias table can keep up with. Measured against this catalog and the
// FragranceNet feed, 21 houses differ only by a leading or trailing token run:
//
//   catalog "Versace"            feed "Gianni Versace"
//   catalog "Rabanne"            feed "Paco Rabanne"
//   catalog "Mugler"             feed "Thierry Mugler"
//   catalog "By Kilian"          feed "Kilian"
//   catalog "Jo Malone London"   feed "Jo Malone"
//   catalog "Arabiyat Prestige"  feed "Arabiyat"
//
// Deriving those at runtime beats hand-maintaining HOUSE_ALIASES per feed.
//
// Three guards keep it honest. The shorter name must be a CONTIGUOUS prefix or
// suffix run of the longer one, so "My" never bridges to "Pardon My Fro". It
// must contain a token of four or more characters, which rejects initialisms.
// And the bridge must be UNIQUE — if two feed houses both look like candidates
// we take neither. On top of all that, bridging only widens which house bucket
// is searched; the product NAME still has to match on its own, so a wrong
// bridge almost never produces a wrong image.

/** true when `b` is a contiguous leading or trailing token run of `a`. */
function isTokenRun(a: string, b: string): boolean {
  const A = a.split(" ");
  const B = b.split(" ");
  if (B.length >= A.length) return false;
  return (
    A.slice(0, B.length).join(" ") === b || A.slice(A.length - B.length).join(" ") === b
  );
}

function bridgeHouse(houseNorm: string, feedHouses: Set<string>): string | null {
  if (feedHouses.has(houseNorm)) return null;

  // Rule 1 — contiguous token run. "Versace" / "Gianni Versace".
  const runHits: string[] = [];
  for (const f of feedHouses) {
    if (isTokenRun(f, houseNorm) || isTokenRun(houseNorm, f)) {
      const shorter = f.split(" ").length < houseNorm.split(" ").length ? f : houseNorm;
      if (shorter.split(" ").some((t) => t.length >= 4)) runHits.push(f);
    }
  }
  if (runHits.length === 1) return runHits[0];

  // Rule 2 — the two sides disagree only about WHERE THE SPACES GO.
  //   catalog "Montblanc"        feed "Mont Blanc"
  //   catalog "ALREHAB PERFUMES" feed "Al Rehab"
  //   catalog "DS Durga"         feed "D.S. & Durga"
  // Requires exact equality once spaces are removed, so it is close to
  // risk-free — two different houses almost never collide this way.
  const squashed = houseNorm.replace(/ /g, "");
  const sqHits: string[] = [];
  for (const f of feedHouses) if (f.replace(/ /g, "") === squashed) sqHits.push(f);
  if (sqHits.length === 1) return sqHits[0];

  // Rule 3 — one side's tokens are a strict SUBSET of the other's, in any
  // order and not necessarily contiguous. Rule 1 cannot see a word deleted
  // from the middle:
  //   catalog "Maison Martin Margiela"  feed "Maison Margiela"
  //   catalog "Arabiyat Prestige"       feed "Arabiyat Prestige Gelato Raspberry Ripple"
  // (that second one is a malformed brand field on the retailer's side, and
  // it is worth 121 catalog rows on its own)
  //
  // Guards, because this is the loosest of the three: the smaller side needs
  // at least two tokens, every one of them four or more characters, and the
  // resolution must be unique. Without those, short generic words like "rose"
  // or "no" would bridge unrelated houses.
  const H = new Set(houseNorm.split(" "));
  const subHits: string[] = [];
  for (const f of feedHouses) {
    const Fs = new Set(f.split(" "));
    const smaller = Fs.size < H.size ? Fs : H;
    const larger = Fs.size < H.size ? H : Fs;
    if (smaller.size === larger.size || smaller.size < 2) continue;
    let contained = true;
    for (const t of smaller) {
      if (!larger.has(t) || t.length < 4) { contained = false; break; }
    }
    if (contained) subHits.push(f);
  }
  return subHits.length === 1 ? subHits[0] : null;
}

// ---- GTIN (barcode) normalization + validation ----
//
// Everything is normalized to GTIN-14 by left-padding with zeros, so a US
// feed's UPC-12 and an EU feed's EAN-13 for the same physical product resolve
// to the same key. Without that, the same bottle from allbeauty and from
// Douglas would look like two different products.
//
// Validation matters more than usual here. Awin states plainly that it does
// NOT validate ean/upc/gtin, and advertisers export junk constantly: empty
// strings, "0", "N/A", "-", and Excel-truncated values that silently dropped a
// leading zero. A wrong barcode is worse than a missing one, because it puts
// the wrong bottle's photo on a fragrance page and then persists that mistake
// into the catalog for every future run.

/** Standard GTIN mod-10 check digit, valid for GTIN-8/12/13/14. */
function hasValidGtinCheckDigit(digits: string): boolean {
  const body = digits.slice(0, -1);
  const check = Number(digits[digits.length - 1]);
  let sum = 0;
  // Weights alternate 3,1 from the rightmost body digit leftwards.
  for (let i = 0; i < body.length; i++) {
    const d = Number(body[body.length - 1 - i]);
    sum += i % 2 === 0 ? d * 3 : d;
  }
  return (10 - (sum % 10)) % 10 === check;
}

/**
 * Returns a GTIN-14 string, or null if the input isn't a plausible barcode.
 * Rejects: non-numeric junk, wrong lengths, all-zero placeholders, and
 * anything failing the check digit.
 */
function normalizeGtin(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  // Real GTINs are 8, 12, 13 or 14 digits. Anything else is a SKU, an internal
  // id, or a mangled export.
  if (![8, 12, 13, 14].includes(digits.length)) return null;
  if (/^0+$/.test(digits)) return null; // "0", "00000000", etc.
  if (!hasValidGtinCheckDigit(digits)) return null;
  return digits.padStart(14, "0");
}

// ---- Minimal CSV/TSV parser (handles quoted fields with embedded delims) ----
function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === delimiter) {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (c === "\r") {
      // ignore; handled by \n
    } else {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function pickColumn(header: string[], candidates: string[]): number {
  const norm = header.map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
  for (const cand of candidates) {
    const idx = norm.indexOf(cand.replace(/[^a-z0-9]/g, ""));
    if (idx !== -1) return idx;
  }
  return -1;
}

interface FeedProduct {
  imageUrl: string;
  /** Higher wins when several feed rows map to the same fragrance. */
  quality: number;
  /** GTIN-14 normalized barcode, or null when the feed omitted/mangled it. */
  ean: string | null;
  /** Deep link to the retailer's product page, for the Buy CTA. */
  productUrl: string | null;
  /** Price in the feed's currency (sale price preferred when present). */
  price: number | null;
  /** ISO code from the feed; defaults to USD when the feed omits it. */
  currency: string;
}

// Feed prices arrive as "129.99", "$129.99", "129.99 USD" or "1,299.00"
// depending on the network. Pull the first number out; null when absent.
export function parsePrice(raw: string | undefined | null): number | null {
  if (!raw) return null;
  const m = raw.replace(/,/g, "").match(/\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

interface LoadedFeed {
  /** Exact and loose house+name keys -> product. */
  byKey: Map<string, FeedProduct>;
  /** GTIN-14 -> product. The language-proof path. */
  byEan: Map<string, FeedProduct>;
  /** How many feed rows carried a usable barcode (for the coverage report). */
  withEan: number;
  /** How many rows had something in the EAN column that failed validation. */
  badEan: number;
  /** Every normalized house present in the feed, for miss classification and
   *  for bridgeHouse to resolve against. */
  houses: Set<string>;
  /** house -> the loose token set of every product that house sells. Used ONLY
   *  by the miss audit, to answer "is this a matcher failure or does the
   *  retailer simply not sell this bottle?" */
  looseByHouse: Map<string, Set<string>[]>;
}

// Retailer titles bundle the fragrance name with the product type and size:
//   "Drakkar Noir Cologne for Men - Body Spray 6.0 oz"
// Everything after " - " is product type and size, and "Cologne/Perfume for
// Men/Women" is boilerplate. Strip both to recover the actual fragrance
// name ("Drakkar Noir") so it can match a catalog row.
function cleanFeedTitle(title: string): string {
  let t = title.split(" - ")[0];
  t = t.replace(/\b(cologne|perfume)\b/gi, " ");
  t = t.replace(/\bfor (men|women|unisex)\b/gi, " ");
  t = t.replace(/\b(tester|unboxed)\b/gi, " ");
  // Size and packaging words inline in the title, with no " - " separator
  // (Escentual: "Versace Eros Eau de Toilette Spray 100ml"). Left in, every
  // key carried "100ml" and matched nothing in the catalog.
  t = t.replace(/\b\d+(?:[.,]\d+)?\s*(?:ml|g|oz|fl\.?\s*oz)\b/gi, " ");
  t = t.replace(/\b(natural spray|refillable spray|spray|refillable|refill|vaporisateur)\b/gi, " ");
  return t.replace(/\s+/g, " ").trim();
}

// Feeds carry knockoff "Type Perfume Oil" products: cheap imitations sold
// under the original's name ("Baccarat Rouge 540 Type Perfume Oil"). Their
// images are generic oil vials, so matching one would put a knockoff photo
// on a real fragrance's page. Excluded outright.
function isKnockoffOil(title: string): boolean {
  return /\b(type)\b.*\boil\b|concentrated perfume oil/i.test(title);
}

// Rank the product types that map to the same fragrance so the real bottle
// wins over an after-shave balm or shower gel that shares its name.
function productQuality(title: string): number {
  // A refill pouch/bottle is not the retail bottle. Now that "refill" is
  // stripped from the match key, rank it lowest so its photo only wins when
  // the feed has no real bottle for that fragrance. ("Refillable" is a normal
  // bottle and is not caught by this.)
  if (/\brefill\b/i.test(title)) return 1;
  if (/eau de (parfum|toilette|cologne)|extrait|parfum spray|cologne spray/i.test(title)) {
    return /tester/i.test(title) ? 2 : 3; // real bottle; testers slightly lower
  }
  if (/after ?shave|body spray|shower gel|deodorant|body lotion|body wash|balm/i.test(title)) {
    return 1; // ancillary product, not the bottle
  }
  return 2;
}

// Sniff the delimiter from the header line rather than trusting the file
// extension. CJ's Google-format export arrives as "<name>-shopping.txt"
// (tab-separated despite the .txt extension), Awin ships .csv, and some
// networks ship .tsv. Whichever candidate appears most in the header wins.
function sniffDelimiter(text: string): string {
  const firstLine = text.slice(0, text.indexOf("\n") === -1 ? text.length : text.indexOf("\n"));
  const candidates = ["\t", ",", "|", ";"];
  let best = ",";
  let bestCount = 0;
  for (const c of candidates) {
    const count = firstLine.split(c).length - 1;
    if (count > bestCount) {
      bestCount = count;
      best = c;
    }
  }
  return best;
}

async function loadFeed(feedPath: string): Promise<LoadedFeed> {
  const raw = await fs.readFile(feedPath, "utf8");
  const delimiter = sniffDelimiter(raw);
  console.log(
    `  delimiter detected: ${delimiter === "\t" ? "TAB" : JSON.stringify(delimiter)}`,
  );
  const rows = parseDelimited(raw, delimiter).filter((r) => r.length > 1);
  if (rows.length === 0) throw new Error("feed is empty");

  const header = rows[0];
  const nameIdx = pickColumn(header, FEED_COLUMNS.name);
  const brandIdx = pickColumn(header, FEED_COLUMNS.brand);
  const imageIdx = pickColumn(header, FEED_COLUMNS.imageUrl);
  // Optional: a feed without a barcode column still works, it just can't
  // teach us any EANs or match a foreign-language title.
  // First candidate column that actually CARRIES data, not merely the first
  // that exists. Escentual's Awin feed ships an `ean` column that is empty on
  // every row while the real barcodes sit in `product_GTIN`; taking the first
  // header hit read 0 barcodes out of 7,896.
  const eanIdx = (() => {
    for (const cand of FEED_COLUMNS.ean) {
      const idx = pickColumn(header, [cand]);
      if (idx !== -1 && rows.slice(1, 2001).some((r) => (r[idx] ?? "").trim())) return idx;
    }
    return pickColumn(header, FEED_COLUMNS.ean);
  })();
  // Optional: powers the Buy CTA. A feed without them still backfills images.
  const urlIdx = pickColumn(header, FEED_COLUMNS.productUrl);
  const priceIdx = pickColumn(header, FEED_COLUMNS.price);
  const salePriceIdx = pickColumn(header, FEED_COLUMNS.salePrice);
  const currencyIdx = pickColumn(header, FEED_COLUMNS.currency);
  if (urlIdx === -1) {
    console.log("  ! no product-URL column found — offers won't be written for this feed.");
  }
  if (eanIdx === -1) {
    console.log(
      `  ! no barcode column found (looked for: ${FEED_COLUMNS.ean.join(", ")})\n` +
        `    Name matching only. If this is a non-English feed, expect a low match rate.`,
    );
  }
  if (nameIdx === -1 || brandIdx === -1 || imageIdx === -1) {
    throw new Error(
      `Could not find required columns in the feed header.\n` +
        `Header was: ${header.join(" | ")}\n` +
        `Update FEED_COLUMNS in this script to match (need name, brand, imageUrl).`,
    );
  }

  const byKey = new Map<string, FeedProduct>();
  const byEan = new Map<string, FeedProduct>();
  const houses = new Set<string>();
  const looseByHouse = new Map<string, Set<string>[]>();
  let skippedKnockoff = 0;
  let withEan = 0;
  let badEan = 0;
  let deHousedKeys = 0;
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const rawTitle = (r[nameIdx] ?? "").trim();
    const brand = (r[brandIdx] ?? "").trim();
    const imageUrl = (r[imageIdx] ?? "").trim();
    if (!rawTitle || !brand || !imageUrl) continue;

    if (isKnockoffOil(rawTitle)) {
      skippedKnockoff++;
      continue;
    }

    const name = cleanFeedTitle(rawTitle);
    if (!name) continue;

    const rawEan = eanIdx === -1 ? "" : (r[eanIdx] ?? "").trim();
    const ean = normalizeGtin(rawEan);
    if (ean) withEan++;
    else if (rawEan) badEan++;

    const quality = productQuality(rawTitle);
    // Buy-CTA data. Sale price wins when the feed carries both, since that's
    // what the shopper actually pays on arrival.
    const productUrl = urlIdx === -1 ? null : (r[urlIdx] ?? "").trim() || null;
    const price =
      (salePriceIdx === -1 ? null : parsePrice(r[salePriceIdx])) ??
      (priceIdx === -1 ? null : parsePrice(r[priceIdx]));
    const currency =
      (currencyIdx === -1 ? "" : (r[currencyIdx] ?? "").trim().toUpperCase()) || "USD";
    const product: FeedProduct = { imageUrl, quality, ean, productUrl, price, currency };

    // Index under the exact key, the loose (concentration-stripped) key, and
    // the de-housed variants of both. Exact is tried first at match time, so
    // the wider keys only ever fill in where exact found nothing.
    const houseNorm = normHouse(brand);
    houses.add(houseNorm);
    const loose = new Set(looseNameKey(name).split(" ").filter(Boolean));
    if (loose.size) {
      const pool = looseByHouse.get(houseNorm);
      if (pool) pool.push(loose);
      else looseByHouse.set(houseNorm, [loose]);
    }
    const keys = [matchKey(brand, name), looseMatchKey(brand, name)];
    const deHoused = deHouseName(name, brand);
    if (deHoused) {
      keys.push(...keysFor(houseNorm, deHoused));
      deHousedKeys++;
    }
    for (const key of keys) {
      const existing = byKey.get(key);
      if (!existing || quality > existing.quality) {
        byKey.set(key, product);
      }
    }

    if (ean) {
      const existing = byEan.get(ean);
      if (!existing || quality > existing.quality) {
        byEan.set(ean, product);
      }
    }
  }
  if (skippedKnockoff > 0) {
    console.log(`  skipped ${skippedKnockoff} knockoff "type" oil products`);
  }
  if (eanIdx !== -1) {
    console.log(
      `  barcodes: ${withEan} usable, ${badEan} rejected (bad check digit / placeholder / wrong length)`,
    );
  }
  if (deHousedKeys > 0) {
    console.log(`  ${deHousedKeys} feed rows also indexed with house tokens removed`);
  }
  return { byKey, byEan, withEan, badEan, houses, looseByHouse };
}

// ---- Miss audit ----
//
// The old diagnose split misses into "house missing" and "house OK, name
// differs", and labelled the second one "matcher could be improved". That
// label was wrong and it cost real time chasing phantom headroom.
//
// A name that differs is USUALLY a bottle the retailer doesn't sell, not a
// bottle the matcher fumbled. This distinguishes the two by measuring the best
// word overlap between the catalog name and everything that house actually
// sells:
//
//   0.00        not one shared word. The product is absent. Nothing to fix.
//   < 0.34      barely related. Almost always a different bottle.
//   0.34-0.50   ambiguous.
//   >= 0.50     genuinely close. THIS is the only bucket worth looking at.
//
// Measured on FragranceNet + FragranceShop against an 11,667-row catalog, the
// >= 0.50 bucket held 1,478 rows, and hand-checking them showed they are
// overwhelmingly real flanker distinctions the matcher SHOULD refuse:
// "Club de Nuit Intense Man" vs "Club de Nuit Intense", "Ombre Leather 2018"
// vs "Ombre Leather", "Journey Man" vs "Journey". Three further heuristics
// (space-insensitive keys, house-initial stripping, collection-prefix
// suffixing) recovered 42 rows between them out of 8,362 misses. That is the
// ceiling, and it is why the answer to low coverage is more feeds, not more
// matcher.
function bestOverlap(name: string, pool: Set<string>[] | undefined): number {
  if (!pool || !pool.length) return -1; // house not carried
  const t = new Set(looseNameKey(name).split(" ").filter(Boolean));
  if (!t.size) return -1;
  let best = 0;
  for (const p of pool) {
    let inter = 0;
    for (const w of t) if (p.has(w)) inter++;
    if (!inter) continue;
    const j = inter / (t.size + p.size - inter);
    if (j > best) best = j;
  }
  return best;
}

const args = process.argv.slice(2);
const FEED = args.find((a) => a.startsWith("--feed="))?.split("=")[1];
const DRY = args.includes("--dry");
const DIAGNOSE = args.includes("--diagnose");
const LIMIT = Number(args.find((a) => a.startsWith("--limit="))?.split("=")[1] ?? "0");
// Display name for the retailer this feed belongs to, e.g.
//   --retailer="FragranceNet"
// When set (and the feed carries a product-URL column), each match also
// writes a row into fragrance_offers so the Buy CTA can list it with a
// price. Omit it to backfill images only, exactly as before.
const RETAILER = args.find((a) => a.startsWith("--retailer="))?.split("=")[1]?.trim();

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  { auth: { persistSession: false } },
);

interface CatalogRow {
  id: string;
  name: string;
  house: string;
  bottle_image_url: string | null;
  popularity_rank: number | null;
  /** Learned from a previous feed run. Null until an English feed teaches it. */
  ean: string | null;
}

// Raw match count is misleading: a 7,000-row catalog scraped from a
// reference site has a long tail of niche and discontinued fragrances no
// retailer stocks. What matters is whether the fragrances users actually
// open have images. These bands report coverage weighted by popularity.
const POPULARITY_BANDS: Array<{ label: string; max: number }> = [
  { label: "top 100", max: 100 },
  { label: "top 500", max: 500 },
  { label: "top 1000", max: 1000 },
  { label: "top 2500", max: 2500 },
];

async function main() {
  if (!FEED) {
    console.error("Missing --feed=PATH (the affiliate product feed .csv/.tsv).");
    process.exit(1);
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in scraper/.env.");
    process.exit(1);
  }

  console.log(`--- Affiliate image backfill ---`);
  console.log(`  feed: ${path.resolve(FEED)}`);
  if (DRY) console.log(`  (dry run, no DB writes)`);

  const feed = await loadFeed(FEED);
  console.log(`  feed products indexed: ${feed.byKey.size}\n`);

  // Set of normalized house names present in the feed, so we can tell a
  // "house isn't carried by this retailer" miss (unfixable, need another
  // feed) apart from a "house matches but the name didn't" miss (fixable
  // in the matcher).
  const feedHouses = feed.houses;

  // Memoized catalog-house -> feed-house bridge. Resolved lazily per house
  // rather than up front, because the catalog is streamed in pages and we
  // never hold the full house list at once.
  const bridgeCache = new Map<string, string | null>();
  function bridgeFor(houseNorm: string): string | null {
    let b = bridgeCache.get(houseNorm);
    if (b === undefined) {
      b = bridgeHouse(houseNorm, feedHouses);
      bridgeCache.set(houseNorm, b);
    }
    return b;
  }

  const diag = {
    houseMissing: 0,
    houseHitNameMiss: 0,
    /** Matches that only happened because house tokens were stripped out of
     *  the catalog name. */
    deHousedHits: 0,
    /** Matches that only happened under a bridged house name. */
    bridgedHits: 0,
    /** Miss audit: best word overlap against what that house actually sells. */
    overlapNone: 0,
    overlapWeak: 0,
    overlapMid: 0,
    overlapClose: 0,
    closeSamples: [] as string[],
    houseMissSamples: new Map<string, number>(),
    nameMissSamples: [] as string[],
    // How each match was made, and how many barcodes this run taught the
    // catalog. eansLearned is the number to watch on an English feed: it is
    // the size of the bridge the next German feed gets to walk across.
    matchedByEan: 0,
    matchedByName: 0,
    eansLearned: 0,
    // [matched, total] per popularity band
    bands: POPULARITY_BANDS.map(() => [0, 0] as [number, number]),
  };

  function recordBand(rank: number | null, didMatch: boolean) {
    if (rank === null) return;
    POPULARITY_BANDS.forEach((b, i) => {
      if (rank <= b.max) {
        diag.bands[i][1]++;
        if (didMatch) diag.bands[i][0]++;
      }
    });
  }

  const PAGE = 500;
  let offset = 0;
  let scanned = 0;
  let matched = 0;
  let updated = 0;
  let alreadyOk = 0;
  let offersWritten = 0;

  while (true) {
    if (LIMIT && scanned >= LIMIT) break;
    const { data, error } = await supabase
      .from("fragrances")
      .select("id, name, house, bottle_image_url, popularity_rank, ean")
      .order("id")
      .range(offset, offset + PAGE - 1)
      .returns<CatalogRow[]>();
    if (error) {
      console.error("Supabase query failed:", error.message);
      process.exit(1);
    }
    if (!data || data.length === 0) break;

    for (const row of data) {
      if (LIMIT && scanned >= LIMIT) break;
      scanned++;

      // Whether this row still needs an image. Note we do NOT skip the row
      // when it doesn't: a fragrance that already got its photo from feed A
      // can still gain a BUY OFFER from feed B, and the whole point of the
      // offers table is collecting every retailer that stocks a bottle.
      // Image writes stay gated on this flag further down.
      const needsImage = isBlockedOrEmpty(row.bottle_image_url);
      if (!needsImage) {
        alreadyOk++;
        // Still counts as COVERED in the popularity bands, otherwise each
        // successive run looks like a regression as previously-filled rows
        // drop out of the denominator.
        recordBand(row.popularity_rank, true);
      }

      // Match order matters. Barcode first: it is exact, language-proof, and
      // the only thing that works against Douglas_DE and Flaconi's German
      // titles. Falls back to exact name+house, then the
      // concentration-stripped loose key.
      //
      // row.ean is null until an English-language feed teaches it (see the
      // write-back below), so the intended sequence is: run an English feed
      // first to learn barcodes, then run the German feeds.
      const byEanHit = row.ean ? feed.byEan.get(row.ean) : undefined;

      // Widening order, cheapest and most literal first. Every step after the
      // first two only ever runs when everything before it found nothing, so
      // a precise match can never be displaced by a fuzzier one.
      //
      //   1. barcode
      //   2. exact house + name, then concentration-stripped name
      //   3. same, with house tokens stripped out of the catalog name
      //   4. all of the above again under a bridged house name
      const houseNorm = normHouse(row.house);
      const bridged = bridgeFor(houseNorm);
      const nameCands = [row.name];
      const deHoused = deHouseName(row.name, row.house);
      if (deHoused) nameCands.push(deHoused);

      let nameHit: FeedProduct | undefined;
      outer: for (const h of bridged ? [houseNorm, bridged] : [houseNorm]) {
        for (const n of nameCands) {
          for (const k of keysFor(h, n)) {
            const f = feed.byKey.get(k);
            if (f) {
              nameHit = f;
              if (h !== houseNorm) diag.bridgedHits++;
              else if (n !== row.name) diag.deHousedHits++;
              break outer;
            }
          }
        }
      }

      const hit = byEanHit ?? nameHit;
      const matchedBy: "ean" | "name" = byEanHit ? "ean" : "name";
      if (!hit) {
        // Only count rows that still need an image; already-covered rows
        // were recorded above and must not be double-counted.
        if (needsImage) recordBand(row.popularity_rank, false);
        // Classify the miss so we know whether the matcher or the feed is
        // the problem.
        // normHouse already lowercases, strips punctuation and applies
        // aliases, producing the same form used in the feed lookup keys.
        if (feedHouses.has(houseNorm) || bridged) {
          diag.houseHitNameMiss++;
          const pool =
            feed.looseByHouse.get(houseNorm) ??
            (bridged ? feed.looseByHouse.get(bridged) : undefined);
          const j = bestOverlap(row.name, pool);
          if (j === 0) diag.overlapNone++;
          else if (j < 0.34) diag.overlapWeak++;
          else if (j < 0.5) diag.overlapMid++;
          else {
            diag.overlapClose++;
            if (diag.closeSamples.length < 15) {
              diag.closeSamples.push(`${row.house} — ${row.name}`);
            }
          }
        } else {
          diag.houseMissing++;
          diag.houseMissSamples.set(
            row.house,
            (diag.houseMissSamples.get(row.house) ?? 0) + 1,
          );
        }
        continue;
      }
      if (needsImage) recordBand(row.popularity_rank, true);
      matched++;
      if (matchedBy === "ean") diag.matchedByEan++;
      else diag.matchedByName++;

      // Learn the barcode. When we matched by NAME against a feed row that
      // carries a valid GTIN, persist it so a later run against a
      // foreign-language feed can match this row without parsing its title.
      // This is the whole reason the ean column exists: the catalog is
      // scraped from a source that publishes no barcodes, so the only way to
      // acquire them is to learn them from feeds we can already match.
      const learnedEan =
        matchedBy === "name" && hit.ean && hit.ean !== row.ean ? hit.ean : null;
      if (learnedEan) diag.eansLearned++;

      if (DRY) {
        console.log(
          `  [dry] ${row.house} — ${row.name}` +
            `${needsImage ? ` -> ${hit.imageUrl}` : " (image already set)"}` +
            ` (via ${matchedBy}${learnedEan ? `, would learn ean ${learnedEan}` : ""})` +
            `${hit.productUrl ? ` | offer ${hit.price != null ? `$${hit.price}` : "no price"}` : ""}`,
        );
        continue;
      }

      // Image + learned barcode. Only touch bottle_image_url when the row
      // still needs one, so a second feed can't overwrite a licensed image.
      const patch: { bottle_image_url?: string; ean?: string } = {};
      if (needsImage) patch.bottle_image_url = hit.imageUrl;
      if (learnedEan) patch.ean = learnedEan;

      if (Object.keys(patch).length > 0) {
        const { error: upErr } = await supabase
          .from("fragrances")
          .update(patch)
          .eq("id", row.id);
        if (upErr) {
          console.warn(`  ! ${row.house} — ${row.name}: ${upErr.message}`);
        } else if (needsImage) {
          updated++;
          if (updated % 100 === 0) console.log(`  ✓ ${updated} images backfilled`);
        }
      }

      // Buy offer. Written for EVERY match, including rows whose image came
      // from an earlier feed — that's how a fragrance accumulates several
      // retailers and earns the price picker on the detail page.
      if (RETAILER && hit.productUrl) {
        const { error: offErr } = await supabase.from("fragrance_offers").upsert(
          {
            fragrance_id: row.id,
            retailer: RETAILER,
            product_url: hit.productUrl,
            price: hit.price,
            currency: hit.currency,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "fragrance_id,retailer" },
        );
        if (offErr) {
          console.warn(`  ! offer ${row.house} — ${row.name}: ${offErr.message}`);
        } else {
          offersWritten++;
        }
      }
    }

    offset += data.length;
    if (data.length < PAGE) break;
  }

  console.log("");
  console.log(
    `Done. scanned=${scanned} needed_image=${scanned - alreadyOk} matched=${matched} ${DRY ? "(dry)" : `updated=${updated}`}`,
  );
  if (RETAILER) {
    console.log(
      `  offers for "${RETAILER}": ${DRY ? "(dry run, none written)" : offersWritten}`,
    );
  } else {
    console.log(
      `  no --retailer= given, so no buy offers were written (images only).`,
    );
  }
  console.log(
    `  matched by barcode: ${diag.matchedByEan}   by name: ${diag.matchedByName}   barcodes learned this run: ${diag.eansLearned}`,
  );
  console.log(
    `  of the name matches, ${diag.deHousedHits} needed house tokens stripped out of the catalog name, ${diag.bridgedHits} needed a bridged house`,
  );
  console.log(
    `Unmatched rows keep the house-initials placeholder. Re-run with a fuller feed to fill more.`,
  );
  if (feed.withEan === 0) {
    console.log(
      `\n  ! This feed carried no usable barcodes, so nothing was learned for\n` +
        `    future runs. Foreign-language feeds (Douglas_DE, Flaconi) will only\n` +
        `    match rows whose barcode an English feed already taught us.`,
    );
  } else if (diag.eansLearned > 0) {
    console.log(
      `\n  ${diag.eansLearned} barcodes learned. A German-language feed can now match those rows directly.`,
    );
  }

  if (DIAGNOSE) {
    console.log("");
    console.log("--- Coverage where it matters (by popularity) ---");
    console.log("    (counts images already licensed from earlier runs)");
    POPULARITY_BANDS.forEach((b, i) => {
      const [m, t] = diag.bands[i];
      const pct = t ? Math.round((100 * m) / t) : 0;
      const bar = "#".repeat(Math.round(pct / 4)).padEnd(25, ".");
      console.log(`  ${b.label.padEnd(9)} ${bar} ${m}/${t}  (${pct}%)`);
    });

    const misses = diag.houseMissing + diag.houseHitNameMiss;
    console.log("");
    console.log("--- Why rows did not match ---");
    console.log(
      `  house not in this feed : ${diag.houseMissing}  (${misses ? Math.round((100 * diag.houseMissing) / misses) : 0}%)  <- retailer doesn't carry it; need a different feed`,
    );
    console.log(
      `  house OK, name differs : ${diag.houseHitNameMiss}  (${misses ? Math.round((100 * diag.houseHitNameMiss) / misses) : 0}%)`,
    );
    // Break that second bucket down honestly. "Name differs" reads like a
    // matcher fault; usually it means the retailer doesn't stock the bottle.
    const nm = diag.houseHitNameMiss || 1;
    const pct = (n: number) => `${Math.round((100 * n) / nm)}%`.padStart(4);
    console.log("");
    console.log("  Of those, best word overlap vs what that house ACTUALLY sells:");
    console.log(
      `    ${String(diag.overlapNone).padStart(5)} ${pct(diag.overlapNone)}  no shared words at all -> product absent, unfixable here`,
    );
    console.log(
      `    ${String(diag.overlapWeak).padStart(5)} ${pct(diag.overlapWeak)}  <0.34, barely related -> almost certainly a different bottle`,
    );
    console.log(
      `    ${String(diag.overlapMid).padStart(5)} ${pct(diag.overlapMid)}  0.34-0.50, ambiguous`,
    );
    console.log(
      `    ${String(diag.overlapClose).padStart(5)} ${pct(diag.overlapClose)}  >=0.50, genuinely close  <- the ONLY matcher headroom`,
    );
    if (diag.closeSamples.length) {
      console.log("");
      console.log("  Closest misses (check these are real flankers, not matcher faults):");
      for (const s of diag.closeSamples) console.log(`     ${s}`);
    }
    console.log("");
    console.log("  Top houses in your catalog missing from this feed:");
    const topMissing = [...diag.houseMissSamples.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15);
    for (const [house, n] of topMissing) {
      console.log(`     ${String(n).padStart(4)}  ${house}`);
    }
    console.log("");
    console.log("  Sample name mismatches (house exists in feed):");
    for (const s of diag.nameMissSamples.slice(0, 15)) {
      console.log(`     ${s}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

// Find a fragrance (D45): types and pure helpers shared by the server
// (lib/find.ts, app/api/find) and the client (components/find-*.tsx).
// No Node built-ins and no Supabase here, so client components can import it.
//
// The filters live in the URL so a results page can be shared, refreshed
// and returned to with Back:
//   /find?g=masculine,unisex&h=amouage,creed&f=amber,spicy&n=frankincense,myrrh
// g = genders, h = canonical house slugs, f = family slugs, n = note slugs.

import { FAMILY_ORDER } from "@/lib/families";

export type Gender = "masculine" | "feminine" | "unisex";

export const GENDERS: { value: Gender; label: string }[] = [
  { value: "masculine", label: "Masculine" },
  { value: "feminine", label: "Feminine" },
  { value: "unisex", label: "Unisex" },
];

/** The 17 families a person can pick ("other" is a catch-all, not a choice). */
export const FIND_FAMILIES = FAMILY_ORDER.filter((f) => f !== "other");

/** A picked house or note: the slug goes in the URL, the label on screen. */
export interface FindPick {
  slug: string;
  label: string;
}

export interface FindFilters {
  genders: Gender[];
  houses: FindPick[];
  families: string[];
  notes: FindPick[];
}

export const EMPTY_FILTERS: FindFilters = { genders: [], houses: [], families: [], notes: [] };

export const MAX_FIND_HOUSES = 6;
export const MAX_FIND_NOTES = 8;
export const FIND_PAGE_SIZE = 50;
/** Pills showing before "More": the rest open in place. */
export const FAMILIES_SHOWN = 8;
export const NOTES_SHOWN = 8;
export const NOTES_TOTAL = 28;

export interface FindRow {
  id: string;
  name: string;
  house: string;
  year: number | null;
  bottle_image_url: string | null;
  /** Which picked notes this bottle carries: indexes into filters.notes. */
  matched: number[];
  /** True for a bottle missing exactly one of three or more picked notes. */
  close: boolean;
}

export interface FindCounts {
  /** Bottles that fit every filter, every note included. */
  exact: number;
  /** Bottles missing exactly one note (only with three or more notes). */
  close: number;
}

export interface FindSuggestion {
  /** The filter to drop, as shown on its chip. */
  label: string;
  /** How many bottles fit once it is dropped. */
  count: number;
}

export interface FindResponse extends FindCounts {
  rows: FindRow[];
  /** Only on an empty first page: the single removal that helps most. */
  suggestion?: FindSuggestion | null;
}

/** One row in the house or note typeahead. */
export interface FindSuggestHit extends FindPick {
  count: number;
}

export function filterCount(f: FindFilters): number {
  return f.genders.length + f.houses.length + f.families.length + f.notes.length;
}

export function filtersToParams(f: FindFilters): URLSearchParams {
  const p = new URLSearchParams();
  if (f.genders.length) p.set("g", f.genders.join(","));
  if (f.houses.length) p.set("h", f.houses.map((x) => x.slug).join(","));
  if (f.families.length) p.set("f", f.families.join(","));
  if (f.notes.length) p.set("n", f.notes.map((x) => x.slug).join(","));
  return p;
}

export function findHref(f: FindFilters): string {
  // Commas are legal in a query string; leaving them unescaped keeps a
  // shared link readable (?n=frankincense,myrrh).
  const q = filtersToParams(f).toString().replace(/%2C/gi, ",");
  return q ? `/find?${q}` : "/find";
}

const SMALL_WORDS = new Set(["of", "the", "de", "and", "du", "la", "le"]);

/**
 * Display case for a catalog note or house slug: "lily-of-the-valley" →
 * "Lily-of-the-Valley", "tonka bean" → "Tonka Bean", "agarwood (oud)" →
 * "Agarwood (Oud)". Small joining words stay lowercase unless first.
 */
export function displayCase(s: string): string {
  let first = true;
  return s.toLowerCase().replace(/[a-z0-9À-ɏ']+/g, (w) => {
    const keep = !first && SMALL_WORDS.has(w);
    first = false;
    return keep ? w : w.charAt(0).toUpperCase() + w.slice(1);
  });
}

/**
 * A selected pill's fill: its own swatch, slightly darker. Multiplies each
 * channel, so the hue holds and only the value drops.
 */
export function darken(hex: string, k = 0.9): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const ch = (shift: number) =>
    Math.round(((n >> shift) & 255) * k)
      .toString(16)
      .padStart(2, "0");
  return `#${ch(16)}${ch(8)}${ch(0)}`.toUpperCase();
}

/** "two" … "twelve" for the empty state ("Nothing matches all four."). */
const NUMBER_WORDS = ["", "", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
export function numberWord(n: number): string | null {
  return NUMBER_WORDS[n] || null;
}

/** The 28 most common notes at the time this shipped, for when the live list can't load. */
export const FALLBACK_POPULAR_NOTES: FindPick[] = [
  "musk", "bergamot", "vanilla", "sandalwood", "amber", "patchouli", "jasmine", "rose",
  "cedar", "vetiver", "tonka bean", "mandarin orange", "lemon", "orange blossom", "lavender",
  "pink pepper", "cardamom", "leather", "iris", "saffron", "violet", "cinnamon", "geranium",
  "grapefruit", "oakmoss", "lily-of-the-valley", "benzoin", "ylang-ylang",
].map((name) => ({ slug: name.replace(/[^a-z0-9]+/g, "-"), label: displayCase(name) }));

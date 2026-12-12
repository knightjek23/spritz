// Find a fragrance (D45), server side: turns the URL into filters with
// display labels, and filters into the find_fragrances_filtered RPC
// (migration 0053).
//
// Houses and families are matched in SQL through house_slug() and
// normalize_family(), the same functions the house and family pages use.
// Notes are resolved here, through the same resolver the note pages use
// (lib/note-aliases.ts) plus every catalog spelling that shares the slug,
// so a note pill finds the bottles its note page lists.
//
// Server-only: reads editorial note files from disk and uses the admin
// client, for the same reason lib/browse-pages.ts does. Returns public
// catalog fields only.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadNote } from "@/lib/notes";
import { resolveNoteQueries } from "@/lib/note-aliases";
import { familyName } from "@/lib/families";
import { canonicalHouseSlug, houseSlug, noteSlug, slugsForCanonicalHouse } from "@/lib/slugs";
import { catalogHouseBySlug } from "@/lib/search-houses";
import {
  FALLBACK_POPULAR_NOTES,
  FIND_FAMILIES,
  FIND_PAGE_SIZE,
  GENDERS,
  MAX_FIND_HOUSES,
  MAX_FIND_NOTES,
  NOTES_TOTAL,
  displayCase,
  filterCount,
  type FindCounts,
  type FindFilters,
  type FindPick,
  type FindResponse,
  type FindRow,
  type FindSuggestion,
  type Gender,
} from "@/lib/find-shared";

type Supa = SupabaseClient<Database>;

// ---------- catalog note index (slug → spellings + count) ----------

interface CatalogNote {
  slug: string;
  /** Every stored spelling that slugs to this note, lowercase. */
  names: string[];
  count: number;
}

const CATALOG_TTL_MS = 60 * 60 * 1000;
let catalog: { bySlug: Map<string, CatalogNote>; loadedAt: number } | null = null;
let catalogLoading: Promise<Map<string, CatalogNote>> | null = null;

async function noteCatalog(supabase: Supa): Promise<Map<string, CatalogNote>> {
  if (catalog && Date.now() - catalog.loadedAt < CATALOG_TTL_MS) return catalog.bySlug;
  if (catalogLoading) return catalogLoading;
  catalogLoading = (async () => {
    try {
      const { data, error } = await supabase.rpc("list_canonical_notes", { p_limit: 3000 });
      if (error) throw error;
      const bySlug = new Map<string, CatalogNote>();
      for (const row of data ?? []) {
        if (!row.name) continue;
        const slug = noteSlug(row.name);
        if (!slug) continue;
        const prev = bySlug.get(slug);
        if (prev) {
          prev.count += row.fragrance_count;
          prev.names.push(row.name.toLowerCase());
        } else {
          bySlug.set(slug, { slug, names: [row.name.toLowerCase()], count: row.fragrance_count });
        }
      }
      // An empty answer is a failed load, not a catalog with no notes:
      // don't cache it for an hour.
      if (bySlug.size > 0) catalog = { bySlug, loadedAt: Date.now() };
      return bySlug;
    } finally {
      catalogLoading = null;
    }
  })();
  return catalogLoading;
}

/**
 * The most common notes in the catalog, for the Notes pills: the first 8
 * show, "More notes" opens the next 20. Falls back to the list as it stood
 * at launch if the catalog can't be read, so the section always renders.
 */
export async function popularNotes(limit = NOTES_TOTAL): Promise<FindPick[]> {
  try {
    const bySlug = await noteCatalog(createAdminClient());
    const top = [...bySlug.values()]
      .sort((a, b) => b.count - a.count || a.slug.localeCompare(b.slug))
      .slice(0, limit);
    if (top.length < limit) return FALLBACK_POPULAR_NOTES.slice(0, limit);
    // The most-used spelling names the pill ("ylang-ylang" over "ylang ylang").
    return top.map((n) => ({ slug: n.slug, label: displayCase(n.names[0]) }));
  } catch {
    return FALLBACK_POPULAR_NOTES.slice(0, limit);
  }
}

// ---------- URL → filters ----------

export interface RawFindParams {
  genders: Gender[];
  houseSlugs: string[];
  families: string[];
  noteSlugs: string[];
}

type ParamSource = URLSearchParams | Record<string, string | string[] | undefined>;

function readList(src: ParamSource, key: string): string[] {
  const raw = src instanceof URLSearchParams ? src.get(key) : src[key];
  const s = Array.isArray(raw) ? raw.join(",") : raw ?? "";
  const seen = new Set<string>();
  for (const part of s.split(",")) {
    const v = part.trim().toLowerCase();
    if (v) seen.add(v);
  }
  return [...seen];
}

const GENDER_VALUES = new Set<string>(GENDERS.map((g) => g.value));
const FAMILY_VALUES = new Set<string>(FIND_FAMILIES);

/** Read g / h / f / n. Unknown genders and families are dropped here. */
export function parseFindParams(src: ParamSource): RawFindParams {
  return {
    genders: readList(src, "g").filter((g): g is Gender => GENDER_VALUES.has(g)),
    houseSlugs: readList(src, "h").map((h) => canonicalHouseSlug(houseSlug(h))).filter(Boolean).slice(0, MAX_FIND_HOUSES),
    families: readList(src, "f").filter((f) => FAMILY_VALUES.has(f)),
    noteSlugs: readList(src, "n").map(noteSlug).filter(Boolean).slice(0, MAX_FIND_NOTES),
  };
}

/**
 * Attach display labels. A house or note slug the catalog doesn't know is
 * dropped rather than kept as a filter that can never match.
 */
export async function resolveFilters(raw: RawFindParams, supabase: Supa = createAdminClient()): Promise<FindFilters> {
  const [houses, notes] = await Promise.all([
    Promise.all(
      [...new Set(raw.houseSlugs)].map(async (slug): Promise<FindPick | null> => {
        const hit = await catalogHouseBySlug(slug, supabase);
        return hit ? { slug: hit.slug, label: hit.name } : null;
      }),
    ),
    Promise.all(
      [...new Set(raw.noteSlugs)].map(async (slug): Promise<FindPick | null> => {
        const [editorial, bySlug] = await Promise.all([
          loadNote(slug).catch(() => null),
          noteCatalog(supabase).catch(() => new Map<string, CatalogNote>()),
        ]);
        const stored = bySlug.get(slug);
        if (!editorial && !stored) return null;
        return { slug, label: displayCase(editorial?.name ?? stored?.names[0] ?? slug.replace(/-/g, " ")) };
      }),
    ),
  ]);
  return {
    genders: raw.genders,
    houses: houses.filter((h): h is FindPick => h !== null),
    families: raw.families,
    notes: notes.filter((n): n is FindPick => n !== null),
  };
}

// ---------- filters → RPC ----------

/** Every catalog spelling a note slug covers, lowercase. */
async function noteNames(slug: string, supabase: Supa): Promise<string[]> {
  const [editorial, bySlug] = await Promise.all([
    loadNote(slug).catch(() => null),
    noteCatalog(supabase).catch(() => new Map<string, CatalogNote>()),
  ]);
  const names = new Set(resolveNoteQueries(slug, editorial?.name).map((n) => n.toLowerCase()));
  for (const n of bySlug.get(slug)?.names ?? []) names.add(n);
  return [...names];
}

async function rpcArgs(f: FindFilters, supabase: Supa) {
  const noteGroups = await Promise.all(f.notes.map((n) => noteNames(n.slug, supabase)));
  return {
    p_genders: f.genders,
    p_house_slugs: [...new Set(f.houses.flatMap((h) => slugsForCanonicalHouse(h.slug)))],
    p_families: f.families,
    p_notes: noteGroups,
  };
}

const clampOffset = (n: number) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/** One page of results, exact matches first, then close matches. */
export async function findPage(f: FindFilters, offset = 0, supabase: Supa = createAdminClient()): Promise<FindResponse> {
  const args = await rpcArgs(f, supabase);
  const { data, error } = await supabase.rpc("find_fragrances_filtered", {
    ...args,
    p_limit: FIND_PAGE_SIZE,
    p_offset: clampOffset(offset),
  });
  if (error) throw error;
  const rows = data ?? [];
  const total = f.notes.length;
  return {
    rows: rows.map(
      (r): FindRow => ({
        id: r.id,
        name: r.name,
        house: r.house,
        year: r.year,
        bottle_image_url: r.bottle_image_url,
        matched: r.matched ?? [],
        close: r.match_count !== total,
      }),
    ),
    exact: rows.length > 0 ? Number(rows[0].exact_count) : 0,
    close: rows.length > 0 ? Number(rows[0].close_count) : 0,
  };
}

/** Just the two counts, for the "Show 5 fragrances" button. */
export async function findCounts(f: FindFilters, supabase: Supa = createAdminClient()): Promise<FindCounts> {
  const args = await rpcArgs(f, supabase);
  const { data, error } = await supabase.rpc("find_fragrances_filtered", { ...args, p_limit: 1, p_offset: 0 });
  if (error) throw error;
  const first = (data ?? [])[0];
  return { exact: first ? Number(first.exact_count) : 0, close: first ? Number(first.close_count) : 0 };
}

/**
 * For the empty state: of all the ways to drop one filter, the one that
 * leaves the most bottles. Null when no single removal helps (or there is
 * only one filter, where "remove it" needs no number).
 */
export async function bestRemoval(f: FindFilters, supabase: Supa = createAdminClient()): Promise<FindSuggestion | null> {
  if (filterCount(f) < 2) return null;
  const options: { label: string; next: FindFilters }[] = [
    ...f.genders.map((g) => ({
      label: GENDERS.find((x) => x.value === g)?.label ?? g,
      next: { ...f, genders: f.genders.filter((x) => x !== g) },
    })),
    ...f.houses.map((h) => ({ label: h.label, next: { ...f, houses: f.houses.filter((x) => x.slug !== h.slug) } })),
    ...f.families.map((fam) => ({ label: familyName(fam), next: { ...f, families: f.families.filter((x) => x !== fam) } })),
    ...f.notes.map((n) => ({ label: n.label, next: { ...f, notes: f.notes.filter((x) => x.slug !== n.slug) } })),
  ];
  const counts = await Promise.all(
    options.map((o) => findCounts(o.next, supabase).then((c) => c.exact).catch(() => 0)),
  );
  let best: FindSuggestion | null = null;
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] > 0 && (best === null || counts[i] > best.count)) {
      best = { label: options[i].label, count: counts[i] };
    }
  }
  return best;
}

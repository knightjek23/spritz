// Seasonal Suggestions and Top Scents for Men / Women. Server-only.
//
// Pipeline per list: candidates (quality floor) -> eligibility (gender,
// season) -> score (lib/discovery/score) -> top-30 pool -> rotation
// (lib/discovery/rotation) -> the row's ScrollerRow[]. The same scores, cut
// at 50 with no rotation, are the View all list. "Save money, smell great"
// runs the same scoring over its own pool. Cached until the window ends:
// the key carries the list, the window number and, for seasonal lists, the
// season, so on the first day of a new season the seasonal lists switch
// immediately instead of waiting out the window. Never throws: on any error
// a list returns [] and its section self-hides, like the trending sections.
// Spec: docs/superpowers/specs/2026-10-31-seasonal-and-top-scents-design.md

import "server-only";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ScrollerRow } from "@/components/fragrance-scroller";
import { loadTrendingFeed } from "@/lib/trending/feed";
import { joinTrendingToCatalogCached } from "@/lib/trending/join";
import research from "@/data/scent-research.json";
import { seasonFor, windowIndex, type Season } from "./season";
import { seasonsOf } from "./infer-season";
import { combineScores, type Signals } from "./score";
import { researchMentions, type DiscoveryList, type ResearchFile } from "./research";
import { rotate } from "./rotation";

export type Gender = "men" | "women";

const POOL_SIZE = 30;
const PICKS = 10;
const MAX_UNISEX = 3;
/** Length of the View all list, and its unisex cap (same 3-in-10 share). */
const ALL_SIZE = 50;
const ALL_MAX_UNISEX = 15;
const CANDIDATE_LIMIT = 1500;
const IN_APP_DAYS = 30;
const CACHE_SECONDS = 3600;

interface Candidate {
  id: string;
  name: string;
  house: string;
  bottle_image_url: string | null;
  gender: "masculine" | "feminine" | "unisex" | null;
  season_tags: string[] | null;
  family: string[] | null;
  popularity_rank: number | null;
  top_notes: unknown[] | null;
}

function warn(where: string, err: unknown) {
  console.warn(`[discovery] ${where}:`, err instanceof Error ? err.message : err);
}

// ---------------------------------------------------------------- data

const loadCandidates = unstable_cache(
  async (): Promise<Candidate[]> => {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("fragrances")
      .select("id, name, house, bottle_image_url, gender, season_tags, family, popularity_rank, top_notes")
      .not("bottle_image_url", "is", null)
      .not("popularity_rank", "is", null)
      .order("popularity_rank", { ascending: true })
      .limit(CANDIDATE_LIMIT);
    if (error) throw new Error(error.message);
    // Quality floor: a picture and at least one note.
    return ((data ?? []) as Candidate[]).filter((c) => (c.top_notes ?? []).length > 0);
  },
  ["discovery-candidates"],
  { revalidate: CACHE_SECONDS },
);

const loadInApp = unstable_cache(
  async (): Promise<Array<[string, number]>> => {
    const supabase = createAdminClient();
    const since = new Date(Date.now() - IN_APP_DAYS * 86_400_000).toISOString();
    const counts = new Map<string, number>();
    const { data: adds, error } = await supabase
      .from("collection_items")
      .select("fragrance_id")
      .gte("added_at", since)
      .limit(5000);
    if (error) warn("in-app adds", error.message);
    for (const a of adds ?? []) counts.set(a.fragrance_id, (counts.get(a.fragrance_id) ?? 0) + 1);
    const { data: clicks, error: cErr } = await supabase.rpc("most_clicked_fragrances", {
      p_days: IN_APP_DAYS,
      p_limit: 500,
    });
    if (cErr) warn("in-app clicks", cErr.message);
    for (const c of (clicks ?? []) as Array<{ fragrance_id: string; clicks: number }>) {
      counts.set(c.fragrance_id, (counts.get(c.fragrance_id) ?? 0) + Number(c.clicks));
    }
    return [...counts];
  },
  ["discovery-in-app"],
  { revalidate: CACHE_SECONDS },
);

async function loadTrends(): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  try {
    const feed = await loadTrendingFeed();
    if (!feed) return out;
    const joined = await joinTrendingToCatalogCached("discovery", feed.generated_at, feed.entries);
    const n = joined.length;
    for (const j of joined) {
      if (j.fragranceId) out.set(j.fragranceId, Math.max(out.get(j.fragranceId) ?? 0, n - j.rank + 1));
    }
  } catch (err) {
    warn("trends", err);
  }
  return out;
}

// ---------------------------------------------------------- eligibility

function fitsGender(c: { gender: Candidate["gender"] }, gender: Gender): boolean {
  if (c.gender === "unisex") return true;
  return gender === "men" ? c.gender === "masculine" : c.gender === "feminine";
}

function researchSeasonIds(season: Season): Set<string> {
  const ids = new Set<string>();
  for (const e of (research as ResearchFile).entries) {
    if (e.fragrance_id && e.lists.includes(`seasonal-${season}`)) ids.add(e.fragrance_id);
  }
  return ids;
}

// ----------------------------------------------------------------- build

/** What a list hands back: the rotating row and the full View all list. */
interface Built {
  picks: ScrollerRow[];
  all: ScrollerRow[];
}

interface Scorable {
  id: string;
  gender: Candidate["gender"];
  /** Popularity rank used for scoring; 1 = most popular. */
  rank: number;
  row: ScrollerRow;
}

/**
 * Score the eligible set, then cut it two ways. The row rotates over the
 * top POOL_SIZE exactly as before. The View all list is the top ALL_SIZE
 * in plain score order (no rotation: it is the whole chart, not a window),
 * holding the same share of unisex bottles as the row does.
 */
async function scoreAndCut(
  eligible: Scorable[],
  researchList: DiscoveryList,
  rotationKey: string,
  window: number,
): Promise<Built> {
  if (eligible.length === 0) return { picks: [], all: [] };
  const [inApp, trends] = await Promise.all([loadInApp(), loadTrends()]);
  const signals: Signals = {
    research: researchMentions(research as ResearchFile, researchList, new Date()),
    popularityRank: new Map(eligible.map((c) => [c.id, c.rank])),
    trends,
    inApp: new Map(inApp),
  };
  const ids = eligible.map((c) => c.id);
  const scores = combineScores(ids, signals);
  const byId = new Map(eligible.map((c) => [c.id, c]));

  const ranked = [...ids]
    .sort((a, b) => (scores.get(b) ?? 0) - (scores.get(a) ?? 0) || a.localeCompare(b))
    .map((id) => ({ id, score: scores.get(id) ?? 0, unisex: byId.get(id)!.gender === "unisex" }));

  const picks = rotate(ranked.slice(0, POOL_SIZE), rotationKey, window, {
    size: PICKS,
    maxUnisex: MAX_UNISEX,
  }).map((id) => byId.get(id)!.row);

  const all: ScrollerRow[] = [];
  let unisex = 0;
  for (const r of ranked) {
    if (all.length >= ALL_SIZE) break;
    if (r.unisex && unisex >= ALL_MAX_UNISEX) continue;
    if (r.unisex) unisex++;
    all.push(byId.get(r.id)!.row);
  }
  return { picks, all };
}

async function buildList(gender: Gender, season: Season | null, window: number): Promise<Built> {
  const candidates = await loadCandidates();
  const fromResearch = season ? researchSeasonIds(season) : null;

  const eligible = candidates.filter(
    (c) =>
      fitsGender(c, gender) &&
      (!season || seasonsOf(c).includes(season) || fromResearch!.has(c.id)),
  );
  const list: DiscoveryList = season ? `seasonal-${gender}-${season}` : gender;
  return scoreAndCut(
    eligible.map((c) => ({
      id: c.id,
      gender: c.gender,
      rank: c.popularity_rank as number,
      row: { id: c.id, name: c.name, house: c.house, bottle_image_url: c.bottle_image_url },
    })),
    list,
    list,
    window,
  );
}

// ------------------------------------------------- save money, smell great
//
// Two ways in (decision D41):
//   1. Affordable: a 100 ml price at or under SAVE_MAX_PRICE. A live
//      retailer offer wins; a confident model estimate qualifies a bottle
//      only when offers and alternatives cannot fill the list by themselves,
//      and an estimate is never shown as a figure.
//   2. A known alternative ("dupe") to a pricier, popular bottle. It is
//      scored on the popularity of the bottle it stands in for, so the
//      alternative to a famous fragrance ranks like the famous fragrance.
// Both come from migration 0050. Until that is applied the RPCs error,
// the pool is empty, and the section hides.

const SAVE_MAX_PRICE = 60;

interface SaveCandidate extends Scorable {
  /** Qualified without leaning on an estimated price. */
  solid: boolean;
}

const loadSaveMoneyPool = unstable_cache(
  async (): Promise<SaveCandidate[]> => {
    const supabase = createAdminClient();
    const [aff, dupes] = await Promise.all([
      supabase.rpc("list_affordable_fragrances", { p_max_price: SAVE_MAX_PRICE, p_limit: 600 }),
      supabase.rpc("list_dupe_alternatives", { p_limit: 400 }),
    ]);
    if (aff.error) warn("save-money affordable (migration 0050 applied?)", aff.error.message);
    if (dupes.error) warn("save-money alternatives (migration 0050 applied?)", dupes.error.message);

    const out = new Map<string, SaveCandidate>();
    // Alternatives first: their caption names the bottle they stand in for,
    // which says more than a price does.
    for (const d of dupes.data ?? []) {
      out.set(d.id, {
        id: d.id,
        gender: d.gender as Candidate["gender"],
        rank: Math.min(d.popularity_rank ?? Infinity, d.original_rank),
        solid: true,
        row: {
          id: d.id,
          name: d.name,
          house: d.house,
          bottle_image_url: d.bottle_image_url,
          caption: `Alternative to ${d.original_name}`,
        },
      });
    }
    for (const a of aff.data ?? []) {
      if (out.has(a.id)) continue;
      const offer = a.price_source === "offer";
      out.set(a.id, {
        id: a.id,
        gender: a.gender as Candidate["gender"],
        rank: a.popularity_rank,
        solid: offer,
        row: {
          id: a.id,
          name: a.name,
          house: a.house,
          bottle_image_url: a.bottle_image_url,
          caption: offer ? `From $${Math.round(Number(a.price))}` : null,
        },
      });
    }
    return [...out.values()];
  },
  ["discovery-save-money-pool"],
  { revalidate: CACHE_SECONDS },
);

async function buildSaveMoney(gender: Gender, window: number): Promise<Built> {
  const pool = (await loadSaveMoneyPool()).filter((c) => fitsGender(c, gender));
  const solid = pool.filter((c) => c.solid);
  // Estimates only make up the numbers when the solid set is short.
  const eligible = solid.length >= ALL_SIZE ? solid : pool;
  return scoreAndCut(eligible, gender, `save-${gender}`, window);
}

// -------------------------------------------------------------- public

async function cached(key: string[], build: () => Promise<Built>, where: string): Promise<Built> {
  try {
    return await unstable_cache(build, ["discovery-v2", ...key], { revalidate: CACHE_SECONDS })();
  } catch (err) {
    warn(where, err);
    return { picks: [], all: [] };
  }
}

function topScents(gender: Gender): Promise<Built> {
  const window = windowIndex(new Date());
  return cached([gender, String(window)], () => buildList(gender, null, window), `top ${gender}`);
}

/** Top Scents for Men / Women: the row, rotating every 3 days. */
export async function getTopScents(gender: Gender): Promise<ScrollerRow[]> {
  return (await topScents(gender)).picks;
}

/** Top Scents, the full list in score order (View all). */
export async function getTopScentsAll(gender: Gender): Promise<ScrollerRow[]> {
  return (await topScents(gender)).all;
}

async function seasonal(gender: Gender): Promise<{ season: Season; built: Built }> {
  const now = new Date();
  const season = seasonFor(now);
  const window = windowIndex(now);
  const built = await cached(
    ["seasonal", gender, season, String(window)],
    () => buildList(gender, season, window),
    `seasonal ${gender}`,
  );
  return { season, built };
}

/** Seasonal Suggestions: strictly in-season, switches on the season's first day. */
export async function getSeasonalPicks(gender: Gender): Promise<{ season: Season; rows: ScrollerRow[] }> {
  const { season, built } = await seasonal(gender);
  return { season, rows: built.picks };
}

/** Seasonal Suggestions, the full in-season list (View all). */
export async function getSeasonalAll(gender: Gender): Promise<{ season: Season; rows: ScrollerRow[] }> {
  const { season, built } = await seasonal(gender);
  return { season, rows: built.all };
}

function saveMoney(gender: Gender): Promise<Built> {
  const window = windowIndex(new Date());
  return cached(["save", gender, String(window)], () => buildSaveMoney(gender, window), `save ${gender}`);
}

/** Save money, smell great: the row, rotating every 3 days. */
export async function getSaveMoney(gender: Gender): Promise<ScrollerRow[]> {
  return (await saveMoney(gender)).picks;
}

/** Save money, smell great, the full list (View all). */
export async function getSaveMoneyAll(gender: Gender): Promise<ScrollerRow[]> {
  return (await saveMoney(gender)).all;
}

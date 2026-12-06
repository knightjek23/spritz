// Data for "Trending this week". Server-only.
//
// Ranks what Spritz people actually did with each bottle over the last 7
// days: scanned it, wore it, shelved it, clicked to buy it, each counted
// once per person and weighted (list_trending_activity, migration 0042).
// Until there is enough of that to fill a row, the gap is topped up from
// the weekly search-demand feed (then retailer best sellers), so the row
// never sits there with a single card. Activity always ranks first; the
// top-up only fills what is left, skips anything already shown, and only
// uses feed entries that matched a catalog bottle (so every card links
// somewhere). Never throws: on any failure it returns what it has.
//
// Used by components/trending-section.tsx (the row) and
// lib/lists/registry.ts (the View all page).

import "server-only";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadAreaFeed, isFeedStale, type TrendingArea } from "@/lib/trending/feed";
import { joinTrendingToCatalogCached } from "@/lib/trending/join";
import type { ScrollerRow } from "@/components/fragrance-card";

/** Below this many activity-ranked bottles, top up from the feeds. */
const MIN_ROW = 6;
/** Feeds to top up from, in order. */
const TOP_UP_AREAS: TrendingArea[] = ["google_trends", "retailer_bestsellers"];

// Same rows for every visitor, so cache across requests: the RPC runs
// once per 15 min instead of once per pageview.
const fetchActivityRows = unstable_cache(
  async (limit: number, days: number): Promise<ScrollerRow[] | null> => {
    const supabase = createAdminClient();
    const { data: rows, error } = await supabase.rpc("list_trending_activity", {
      p_limit: limit,
      p_days: days,
    });
    if (error) {
      console.warn("[trending] RPC error (likely migration 0042 not deployed):", error.message);
      return null;
    }
    return (rows ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      house: r.house,
      bottle_image_url: r.bottle_image_url,
    }));
  },
  ["trending-activity-rpc"],
  { revalidate: 900 },
);

/** Catalog-matched entries from the weekly feeds, in feed order, for the
 *  top-up. Never throws: a missing or stale feed just contributes nothing. */
async function feedTopUp(exclude: Set<string>, want: number): Promise<ScrollerRow[]> {
  const out: ScrollerRow[] = [];
  for (const area of TOP_UP_AREAS) {
    if (out.length >= want) break;
    try {
      const feed = await loadAreaFeed(area);
      if (!feed || isFeedStale(feed) || feed.entries.length === 0) continue;
      const joined = await joinTrendingToCatalogCached(area, feed.generated_at, feed.entries.slice(0, 20));
      for (const e of joined) {
        if (out.length >= want) break;
        if (!e.fragranceId || exclude.has(e.fragranceId)) continue;
        exclude.add(e.fragranceId);
        out.push({ id: e.fragranceId, name: e.name, house: e.house, bottle_image_url: e.imageUrl });
      }
    } catch (err) {
      console.warn(`[trending] top-up from ${area} failed:`, err instanceof Error ? err.message : String(err));
    }
  }
  return out;
}

export async function getTrendingThisWeek(limit = 10, days = 7): Promise<ScrollerRow[]> {
  let data: ScrollerRow[] = [];
  try {
    // A failed RPC (e.g. migration not applied yet) is treated as "no
    // activity", so the feeds can still fill the row.
    data = (await fetchActivityRows(limit, days)) ?? [];
  } catch (err) {
    console.warn("[trending] threw:", err instanceof Error ? err.message : String(err));
  }
  // The top-up exists so the row is never nearly empty. It fills to one
  // row's worth at most; a long list is never padded out with feed entries.
  if (data.length < MIN_ROW) {
    const seen = new Set(data.map((r) => r.id));
    data = [...data, ...(await feedTopUp(seen, Math.min(limit, 10) - data.length))];
  }
  return data;
}

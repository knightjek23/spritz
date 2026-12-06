// Catalog-matched rows from one weekly feed, for the View all pages.
// Server-only. Entries that did not match a catalog bottle are left out:
// a list page is for tapping through, and an unmatched card goes nowhere.
// Never throws; a missing, stale or empty feed is an empty list.

import "server-only";
import { loadAreaFeed, isFeedStale, type TrendingArea } from "@/lib/trending/feed";
import { joinTrendingToCatalogCached } from "@/lib/trending/join";
import type { ScrollerRow } from "@/components/fragrance-card";

export async function getFeedRows(area: TrendingArea, limit: number): Promise<ScrollerRow[]> {
  try {
    const feed = await loadAreaFeed(area);
    if (!feed || isFeedStale(feed) || feed.entries.length === 0) return [];
    const joined = await joinTrendingToCatalogCached(area, feed.generated_at, feed.entries.slice(0, limit));
    const seen = new Set<string>();
    const rows: ScrollerRow[] = [];
    for (const e of joined) {
      if (!e.fragranceId || seen.has(e.fragranceId)) continue;
      seen.add(e.fragranceId);
      rows.push({ id: e.fragranceId, name: e.name, house: e.house, bottle_image_url: e.imageUrl });
    }
    return rows;
  } catch (err) {
    console.warn(`[feed-rows] ${area}:`, err instanceof Error ? err.message : String(err));
    return [];
  }
}

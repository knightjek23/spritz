// Per-area trending surfaces. One labeled horizontal scroller per source the
// collector pulls from (search demand, retailer bestsellers, Reddit, Fragrantica).
// Replaces the single "TikTok" section: there is no direct TikTok scrape, so we
// name each surface for what it actually measures.
//
// Each row reads its own per-source feed (data/trending-<area>.json), joins to
// the catalog (exact name + house -> search_fragrances fuzzy >= 0.85), and
// self-hides if its feed is missing, stale, or empty. So Fragrantica simply
// won't render while that source is disabled.
//
// Matches components/trending-section.tsx design tokens. Copy avoids em dashes.

import Link from "next/link";
import { BottleImage } from "@/components/bottle-image";
import { loadAreaFeed, isFeedStale, type TrendingArea } from "@/lib/trending/feed";
import { joinTrendingToCatalogCached } from "@/lib/trending/join";
import type { JoinedTrendingEntry } from "@/lib/trending/types";
import { ViewAllCard } from "@/components/fragrance-card";
import { getFeedRows } from "@/lib/trending/feed-rows";
import { LIST_MAX } from "@/lib/lists/constants";

type AreaDef = { area: TrendingArea; title: string };

/** Each area's View all page (lib/lists/registry.ts). */
const AREA_LIST_SLUG: Record<TrendingArea, string> = {
  google_trends: "most-searched",
  retailer_bestsellers: "best-sellers",
  reddit: "reddit",
  fragrantica: "climbing",
};

// Order = display order. Friendly, on-brand titles for what each source measures.
const DEFAULT_AREAS: AreaDef[] = [
  { area: "google_trends", title: "Most searched this week" },
  { area: "retailer_bestsellers", title: "Best sellers right now" },
  { area: "reddit", title: "What r/fragrance is talking about" },
  // Title deliberately does NOT name the source. The `area` key stays
  // "fragrantica" because it maps to data/trending-fragrantica.json, but no
  // user-facing string credits them: the project rule is private scraper, no
  // UI attribution, and a visible name here flags the data source to affiliate
  // network reviewers as well as to Fragrantica.
  { area: "fragrantica", title: "Climbing the charts" },
];

async function AreaRow({
  area,
  title,
  limit,
  variant,
}: {
  area: TrendingArea;
  title: string;
  limit: number;
  variant: "default" | "compact";
}) {
  const feed = await loadAreaFeed(area); // throws only on schema_version mismatch
  if (!feed || isFeedStale(feed) || feed.entries.length === 0) return null;

  let rows: JoinedTrendingEntry[] = [];
  try {
    // Cached on (area, generated_at): the per-entry fuzzy-match RPCs run
    // once per feed per hour, not once per pageview.
    rows = await joinTrendingToCatalogCached(
      area,
      feed.generated_at,
      feed.entries.slice(0, limit),
    );
  } catch (err) {
    console.warn(`[trending-feeds] join threw for ${area}:`, err instanceof Error ? err.message : String(err));
    return null;
  }
  if (rows.length === 0) return null;

  // View all only when the feed holds more than this row shows. The count
  // is the catalog-matched total, which is what the list page displays.
  const fullCount = feed.entries.length > limit ? (await getFeedRows(area, LIST_MAX)).length : 0;

  return (
    <section className={variant === "compact" ? "mt-6 mb-6" : "w-full mt-6"}>
      <div className="flex items-baseline justify-between mb-3 px-1">
        <h2 className="font-display text-2xl">{title}</h2>
        <span className="font-mono text-[10px] uppercase tracking-widest text-slate">
          This week
        </span>
      </div>

      <div className="-mx-6 px-6 scroll-pl-6 overflow-x-auto snap-x snap-mandatory slim-scrollbar">
        <ul className="flex gap-3 pb-2">
          {rows.map((f) => {
            const inner = (
              <>
                {/* isolate + mix-blend-multiply removes the bottle photo's
                    white background by multiplying it into the paper-toned
                    card backdrop. Matches the detail-page hero treatment;
                    no more white rectangle behind each thumbnail. */}
                <div className="relative aspect-square rounded-xl overflow-hidden bg-paper border border-ink/10 mb-2 isolate">
                  <BottleImage src={f.imageUrl} house={f.house} name={f.name} />
                  <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 bg-cream/90 backdrop-blur-sm rounded-full font-mono text-[10px] text-ink">
                    #{f.rank}
                  </span>
                </div>
                <p className="font-mono text-[10px] uppercase tracking-wider text-slate truncate">
                  {f.house}
                </p>
                <p className="font-display text-sm leading-tight truncate group-hover:text-emerald transition-colors">
                  {f.name}
                </p>
              </>
            );
            return (
              <li key={`${f.rank}-${f.name}`} className="snap-start shrink-0 w-[140px]">
                {f.fragranceId ? (
                  <Link href={`/fragrance/${f.fragranceId}`} className="block group">
                    {inner}
                  </Link>
                ) : (
                  <div className="block">{inner}</div>
                )}
              </li>
            );
          })}
          {fullCount > rows.length && (
            <li className="snap-start shrink-0 w-[140px]">
              <ViewAllCard href={`/lists/${AREA_LIST_SLUG[area]}`} count={fullCount} />
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}

export function TrendingFeeds({
  areas = DEFAULT_AREAS,
  limit = 12,
  variant = "default",
}: {
  areas?: AreaDef[];
  limit?: number;
  variant?: "default" | "compact";
}) {
  return (
    <>
      {areas.map((a) => (
        <AreaRow key={a.area} area={a.area} title={a.title} limit={limit} variant={variant} />
      ))}
    </>
  );
}

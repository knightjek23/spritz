// "Trending this week" surface. Server Component.
//
// The ranking lives in lib/trending/this-week.ts (activity over the last 7
// days, topped up from the weekly feeds when thin). This file only draws it.
//
// Session 01 Finding 4: the tester anchored Pro value on what's
// culturally hot ("Instagram/TikTok famous fragrances"). Trending is the
// library-side answer to that, without diluting positioning by literally
// labeling things "TikTok fragrances."
//
// Render: horizontal scroll row of fragrance cards with bottle thumbnail,
// name and house, ending in a "View all" card when the full list
// (/lists/trending) is longer than the row. Mobile-first.

import { FragranceCard, ViewAllCard } from "@/components/fragrance-card";
import { getTrendingThisWeek } from "@/lib/trending/this-week";
import { LIST_MAX } from "@/lib/lists/constants";

export async function TrendingSection({
  limit = 10,
  days = 7,
  variant = "default",
}: {
  limit?: number;
  days?: number;
  /** "default" for marketing home (full-width section), "compact" for For You feed */
  variant?: "default" | "compact";
}) {
  // One fetch of the full list; the row is its first `limit`. The loader
  // never throws, so a missing migration or a Supabase error just hides
  // the section instead of taking the page down.
  const all = await getTrendingThisWeek(LIST_MAX, days);
  const data = all.slice(0, limit);
  if (data.length === 0) return null;

  return (
    <section className={variant === "compact" ? "mt-6 mb-6" : "w-full mt-6"}>
      <div className="flex items-baseline justify-between mb-3 px-1">
        <h2 className="font-display text-2xl">Trending this week</h2>
        <span className="font-mono text-[10px] uppercase tracking-widest text-slate">
          Last {days} days
        </span>
      </div>

      {/* Horizontal scroller. snap-x snap-mandatory gives a tactile
          carousel feel; the cards are sized so two-and-a-bit are visible
          per screen on mobile, hinting at the scroll. */}
      <div className="-mx-6 px-6 scroll-pl-6 overflow-x-auto snap-x snap-mandatory slim-scrollbar">
        <ul className="flex gap-3 pb-2">
          {data.map((f, i) => (
            <li key={f.id} className="snap-start shrink-0 w-[140px]">
              <FragranceCard row={f} rank={i + 1} />
            </li>
          ))}
          {all.length > data.length && (
            <li className="snap-start shrink-0 w-[140px]">
              <ViewAllCard href="/lists/trending" count={all.length} />
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}

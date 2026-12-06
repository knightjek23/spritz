// Shared presentational scroller for trending-style surfaces. Server component,
// no data fetching of its own: callers pass already-fetched rows. Horizontal
// snap scroller of <FragranceCard>s, with an optional "View all" card at the
// end that opens the full list (app/lists/[slug]).

import { FragranceCard, ViewAllCard, type ScrollerRow, type ViewAll } from "@/components/fragrance-card";

// Re-exported: most callers import the row type from here.
export type { ScrollerRow, ViewAll };

export function FragranceScroller({
  title,
  rows,
  variant = "default",
  showRank = true,
  showHouse = true,
  viewAll,
}: {
  /** Section heading. Omit when the caller renders its own header
      (e.g. Seasonal Suggestions, which needs a subline and a toggle). */
  title?: string;
  rows: ScrollerRow[];
  variant?: "default" | "compact";
  /** Show the #n chip. Off for sets where order isn't a ranking. */
  showRank?: boolean;
  /** Show the house eyebrow on each card. Off when the surrounding
      page is already scoped to one house (e.g. /house/[slug]). */
  showHouse?: boolean;
  /** Full-list link. The card only renders when the full list is longer
      than this row, so it never promises more than there is. */
  viewAll?: ViewAll;
}) {
  if (!rows || rows.length === 0) return null;

  return (
    // Untitled = embedded under a caller's own header (GenderToggle), which
    // owns the section spacing; adding ours too doubled the bottom gap.
    <section className={!title ? undefined : variant === "compact" ? "mt-6 mb-6" : "w-full mt-6"}>
      {title && (
        <div className="flex items-baseline justify-between mb-3 px-1">
          <h2 className="font-display text-2xl">{title}</h2>
        </div>
      )}

      {/* scroll-pl-6 keeps snap-start items aligned to the padded content
          edge (the page gutter). Without it, mandatory snap pulls the
          first card to the full-bleed border edge on load, 24px left of
          every other element on the page. */}
      <div className="-mx-6 px-6 scroll-pl-6 overflow-x-auto snap-x snap-mandatory slim-scrollbar">
        <ul className="flex gap-3 pb-2">
          {rows.map((f, i) => (
            <li key={f.id} className="snap-start shrink-0 w-[140px]">
              <FragranceCard row={f} rank={showRank ? i + 1 : undefined} showHouse={showHouse} />
            </li>
          ))}
          {viewAll && viewAll.count > rows.length && (
            <li className="snap-start shrink-0 w-[140px]">
              <ViewAllCard href={viewAll.href} count={viewAll.count} />
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}

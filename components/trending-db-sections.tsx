// Database-derived trending sections. Each is an async Server Component that
// queries Supabase live (see lib/trending/db-trending.ts) and renders through
// the shared <FragranceScroller>. All self-hide when their query returns empty,
// so they're safe to drop anywhere. No collector / Action dependency.

import { FragranceScroller } from "./fragrance-scroller";
import { GenderToggle } from "./gender-toggle";
import {
  getPopularOnFragrantica,
  getNewThisYear,
  getMostAddedToCollection,
  getMostClickedToBuy,
} from "@/lib/trending/db-trending";
import { LIST_MAX, ROW_LENGTH } from "@/lib/lists/constants";

type Variant = "default" | "compact";

// Every section here loads its full list once (LIST_MAX, the same cached
// call the View all page makes) and shows the first `limit` in the row.
// The row's last card links to /lists/<slug> when there is more to see.

export async function PopularOnFragrantica({
  limit = ROW_LENGTH,
  variant = "default",
}: {
  limit?: number;
  variant?: Variant;
}) {
  // Men / Women toggle, same pills as Seasonal Suggestions. Unisex shows on
  // both sides. Ranked, so the #n chips stay (each side ranks from #1).
  const [men, women] = await Promise.all([
    getPopularOnFragrantica(LIST_MAX, "men"),
    getPopularOnFragrantica(LIST_MAX, "women"),
  ]);
  // Heading deliberately does NOT name the data source. The export and RPC
  // names keep "Fragrantica" because that's what the column means internally,
  // but no user-facing string credits them (private scraper, no UI
  // attribution). This renders on the home page in BOTH auth states, so it was
  // the highest-exposure mention in the app.
  return (
    <GenderToggle
      heading="Most popular right now"
      men={men.slice(0, limit)}
      women={women.slice(0, limit)}
      showRank
      compact={variant === "compact"}
      viewAll={{ href: "/lists/most-popular", men: men.length, women: women.length }}
    />
  );
}

export async function NewThisYear({
  limit = ROW_LENGTH,
  variant = "default",
}: {
  limit?: number;
  variant?: Variant;
}) {
  const rows = await getNewThisYear(LIST_MAX);
  // Not a strict ranking: hide the #n chip.
  return (
    <FragranceScroller
      title="New this year"
      rows={rows.slice(0, limit)}
      variant={variant}
      showRank={false}
      viewAll={{ href: "/lists/new-this-year", count: rows.length }}
    />
  );
}

export async function MostAddedToCollection({
  limit = ROW_LENGTH,
  variant = "default",
}: {
  limit?: number;
  variant?: Variant;
}) {
  const rows = await getMostAddedToCollection(LIST_MAX);
  return (
    <FragranceScroller
      title="Most added to collections"
      rows={rows.slice(0, limit)}
      variant={variant}
      viewAll={{ href: "/lists/most-added", count: rows.length }}
    />
  );
}

/**
 * First-party purchase intent. The honest stand-in for a retailer bestseller
 * list, since no affiliate network publishes a sales rank. Self-hides until
 * there's click volume.
 */
export async function MostClickedToBuy({
  limit = ROW_LENGTH,
  variant = "default",
}: {
  limit?: number;
  variant?: Variant;
}) {
  const rows = await getMostClickedToBuy(LIST_MAX);
  return (
    <FragranceScroller
      title="Most shopped this month"
      rows={rows.slice(0, limit)}
      variant={variant}
      viewAll={{ href: "/lists/most-shopped", count: rows.length }}
    />
  );
}

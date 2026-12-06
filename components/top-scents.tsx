// Top Scents for Men / Women. Server components over the shared scroller.
// Lists rotate every 3 days (lib/discovery/lists), so the order is a
// window's ranking, not a standing chart: no "#n" chips. Each self-hides
// when its list is empty. The last card opens the full list.

import { FragranceScroller } from "./fragrance-scroller";
import { getTopScents, getTopScentsAll } from "@/lib/discovery/lists";

type Variant = "default" | "compact";

export async function TopScentsForMen({ variant = "default" }: { variant?: Variant }) {
  const [rows, all] = await Promise.all([getTopScents("men"), getTopScentsAll("men")]);
  return (
    <FragranceScroller
      title="Top scents for men"
      rows={rows}
      variant={variant}
      showRank={false}
      viewAll={{ href: "/lists/top-men", count: all.length }}
    />
  );
}

export async function TopScentsForWomen({ variant = "default" }: { variant?: Variant }) {
  const [rows, all] = await Promise.all([getTopScents("women"), getTopScentsAll("women")]);
  return (
    <FragranceScroller
      title="Top scents for women"
      rows={rows}
      variant={variant}
      showRank={false}
      viewAll={{ href: "/lists/top-women", count: all.length }}
    />
  );
}

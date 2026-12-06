// Every special fragrance list in one place. Server-only.
//
// The home / Library rows and the View all page (app/lists/[slug]) both
// read their data through the loaders named here, so a list's contents
// cannot differ between its row and its page. Each row component passes
// its own slug to the "View all" card; this file is what makes that slug
// resolve.
//
// A loader returns up to LIST_MAX fragrances and never throws. A list
// shows what it has: nothing here pads a short list.

import "server-only";
import type { ScrollerRow } from "@/components/fragrance-card";
import {
  getPopularOnFragrantica,
  getNewThisYear,
  getMostAddedToCollection,
  getMostClickedToBuy,
} from "@/lib/trending/db-trending";
import { getTrendingThisWeek } from "@/lib/trending/this-week";
import { getFeedRows } from "@/lib/trending/feed-rows";
import { getTopScentsAll, getSeasonalAll, getSaveMoneyAll } from "@/lib/discovery/lists";
import { seasonFor } from "@/lib/discovery/season";
import type { ProFeature } from "@/lib/pro-events";
import { LIST_MAX } from "./constants";

export type ListData =
  | { kind: "flat"; rows: ScrollerRow[] }
  | { kind: "gendered"; men: ScrollerRow[]; women: ScrollerRow[] };

export interface ListDef {
  slug: string;
  /** Page heading. A function when it depends on the date (seasonal). */
  title: string | (() => string);
  /** One line under the heading. */
  subline?: string;
  /** Show #n chips: the order is a ranking, not a rotating selection. */
  ranked: boolean;
  /** Pro only: the feature it is tracked as and the locked-state copy.
   *  The page checks before loading, so picks never reach a free payload. */
  pro?: { feature: ProFeature; body: string };
  /** Left out of the sitemap (Pro lists, and feeds that are often empty). */
  noindex?: boolean;
  load: () => Promise<ListData>;
}

const flat = (rows: Promise<ScrollerRow[]>) => rows.then((r): ListData => ({ kind: "flat", rows: r }));
const gendered = (men: Promise<ScrollerRow[]>, women: Promise<ScrollerRow[]>) =>
  Promise.all([men, women]).then(([m, w]): ListData => ({ kind: "gendered", men: m, women: w }));

function seasonalTitle(): string {
  const s = seasonFor(new Date());
  return `${s[0].toUpperCase()}${s.slice(1)} picks`;
}

export const LISTS: ListDef[] = [
  {
    slug: "most-searched",
    title: "Most searched this week",
    ranked: true,
    noindex: true,
    load: () => flat(getFeedRows("google_trends", LIST_MAX)),
  },
  {
    slug: "best-sellers",
    title: "Best sellers right now",
    ranked: true,
    noindex: true,
    load: () => flat(getFeedRows("retailer_bestsellers", LIST_MAX)),
  },
  {
    slug: "reddit",
    title: "What r/fragrance is talking about",
    ranked: true,
    noindex: true,
    load: () => flat(getFeedRows("reddit", LIST_MAX)),
  },
  {
    // Title deliberately does not name the source (see trending-feeds.tsx).
    slug: "climbing",
    title: "Climbing the charts",
    ranked: true,
    noindex: true,
    load: () => flat(getFeedRows("fragrantica", LIST_MAX)),
  },
  {
    slug: "trending",
    title: "Trending this week",
    subline: "What people scanned, wore, shelved and shopped in the last 7 days.",
    ranked: true,
    load: () => flat(getTrendingThisWeek(LIST_MAX, 7)),
  },
  {
    slug: "seasonal",
    title: seasonalTitle,
    subline: "What people are reaching for this season.",
    ranked: false,
    pro: {
      feature: "seasonal",
      body: "In-season picks for men and women, refreshed every few days and switched over each season. Pro feature.",
    },
    noindex: true,
    load: () =>
      gendered(
        getSeasonalAll("men").then((r) => r.rows),
        getSeasonalAll("women").then((r) => r.rows),
      ),
  },
  {
    slug: "top-men",
    title: "Top scents for men",
    ranked: false,
    load: () => flat(getTopScentsAll("men")),
  },
  {
    slug: "top-women",
    title: "Top scents for women",
    ranked: false,
    load: () => flat(getTopScentsAll("women")),
  },
  {
    slug: "save-money",
    title: "Save money, smell great",
    subline: "Crowd favorites that cost less, and close alternatives to the pricey ones.",
    ranked: false,
    pro: {
      feature: "save_money",
      body: "Well-loved bottles that cost less, and close alternatives to the pricey ones, for men and women. Refreshed every few days. Pro feature.",
    },
    noindex: true,
    load: () => gendered(getSaveMoneyAll("men"), getSaveMoneyAll("women")),
  },
  {
    slug: "most-added",
    title: "Most added to collections",
    subline: "The bottles people put on their shelves in the last 90 days.",
    ranked: true,
    load: () => flat(getMostAddedToCollection(LIST_MAX)),
  },
  {
    slug: "most-shopped",
    title: "Most shopped this month",
    ranked: true,
    load: () => flat(getMostClickedToBuy(LIST_MAX)),
  },
  {
    slug: "most-popular",
    title: "Most popular right now",
    ranked: true,
    load: () => gendered(getPopularOnFragrantica(LIST_MAX, "men"), getPopularOnFragrantica(LIST_MAX, "women")),
  },
  {
    slug: "new-this-year",
    title: "New this year",
    ranked: false,
    load: () => flat(getNewThisYear(LIST_MAX)),
  },
];

export function getListDef(slug: string): ListDef | undefined {
  return LISTS.find((l) => l.slug === slug);
}

export function listTitle(def: ListDef): string {
  return typeof def.title === "function" ? def.title() : def.title;
}

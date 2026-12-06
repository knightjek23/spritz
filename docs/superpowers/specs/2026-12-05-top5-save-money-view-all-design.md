# Top 5, Save Money Smell Great, and View all lists: design

Date: 2026-12-05. Status: approved by Josh 2026-12-05 and built (decision D41, migration 0050).
One change at approval: Save Money, Smell Great also includes known dupes as cheaper alternatives. Section 2 below reflects that. "As built" notes mark where the code differs from the first draft.

## 1. Top 5 on the Owned shelf

**What it is.** A numbered strip of up to five bottles pinned to the top of the Own tab, above the full list. The user's favorites, in their order.

**Layout (Own tab only).**
- Heading "Top 5" with an "Edit" text button on the right.
- Five slots in one row, each a bottle thumbnail with a #1 to #5 chip (same chip as the trending cards). Filled slots link to the fragrance page. Empty slots are dashed outlines with a "+".
- Hidden until the user owns at least one bottle. With fewer than five owned, the extra slots stay empty and tappable.
- The full Owned list underneath is unchanged. Top 5 bottles still appear in it.

**How bottles get in.**
- Tap an empty slot: opens a picker sheet listing owned bottles not already in the Top 5.
- Card menu (the kebab on each Owned row): "Add to Top 5" or "Remove from Top 5". When all five slots are full, "Add to Top 5" opens the Edit sheet so the user chooses what to swap out.
- Edit: a sheet with the five rows, up and down arrows to reorder, and a remove button per row. No drag and drop in v1 (it fights the page scroll on mobile and the native wrappers; arrows are reliable everywhere).

**Data.**
- Migration 0050: `collection_items.top5_rank smallint null check (top5_rank between 1 and 5)`, plus a unique partial index on `(user_id, top5_rank) where top5_rank is not null`.
- New route `PUT /api/collection/top5` with body `{ ids: string[] }` (0 to 5 collection item ids, in order). The server checks every id belongs to the user and has status `own`, clears the old ranks, and writes the new ones in one call. One write path means the order can never half-save.
- `GET /api/collection?status=own` already returns `*`, so `top5_rank` arrives with no change.
- Deleting a bottle removes it from the Top 5 (the row is gone). The remaining bottles close the gap on the next save; the strip renders by rank order, so a gap never shows.

**Plan.** Free for everyone. It is a retention feature and a reason to add bottles, not a paywall moment.

**Not in v1.** Sharing a Top 5 card, a Top 5 on Tried or Wishlist, and feeding the Top 5 into match score weighting. All three are natural follow-ups.

**Copy.**
- Empty slot label for screen readers: "Add a bottle to your Top 5"
- Picker title: "Pick a bottle"
- Picker empty state: "Every bottle you own is already in your Top 5."
- Full state from the card menu: "Your Top 5 is full. Swap one out."

## 2. Save Money, Smell Great

**What it is.** A rotating list with a Men / Women toggle, holding two kinds of bottle: well-loved fragrances that cost little, and known dupes that stand in for pricier ones (added at approval). Same build as Top Scents: scored from the research file, popularity, trends and in-app activity, rotating every 3 days.

**Two ways onto the list.**
- Affordable: a photo, a popularity rank, and a 100 ml price between $15 and $60 in USD. Price priority matches cost-effective options: a live in-stock retailer offer first, a confident model estimate second. The $15 floor keeps travel sprays and samples from passing as cheap full bottles.
- Alternative: a catalog bottle listed in another fragrance's dupes (the existing `fragrances.dupes` data, turned around). Editorial entries always count; AI-written entries need confidence of 0.7 or more. An alternative is scored on the popularity of the bottle it stands in for, so the alternative to a famous fragrance ranks like the famous fragrance.
- Gender rule matches Top Scents (unisex counts for both, capped at 3 per ten).

**Third line on the card.** "Alternative to Aventus" for an alternative. "From $38" when the price is a live retailer offer. Bottles that qualify only on an estimated price show no figure, because the estimates are model recollections and are never presented as a price. If offers and alternatives alone fill a side (50 or more), estimate-only bottles are dropped from that side entirely.

**Note.** With the section Pro only, no dupe pairings reach free users through it. The personal dupes section in the signed-in feed ("Save you money") is unchanged.

**Placement.** Library, directly under Top scents for women. Signed-in feed, under Seasonal picks. Marketing home, under Seasonal picks.

**Plan.** Pro only, changed by Josh 2026-12-06 (first shipped free). Gated the same way as Seasonal: free and signed-out users see the heading with the locked state and trial CTA, and the check runs before the lists load. The `/lists/save-money` page is gated too and kept out of the sitemap. Tracked as Pro feature `save_money`.

**Data.** Two SQL functions in migration 0050: `list_affordable_fragrances` and `list_dupe_alternatives`. `lib/discovery/lists.ts` gains `getSaveMoney(gender)` and `getSaveMoneyAll(gender)`, which merge the two and run the existing score and rotation. Cached per 3-day window like the others. The section hides until the migration is applied.

**Check after applying 0050.** The two count queries at the bottom of the migration show how deep the pool is and how much of it is a live offer. The code already handles either answer (see the estimate rule above).

## 3. Longer lists and a View all card

**Sections covered.** Most searched this week, Best sellers right now, What r/fragrance is talking about, Climbing the charts, Trending this week, Seasonal picks, Top scents for men, Top scents for women, Most added to collections, Most shopped this month, Most popular right now, New this year, and the new Save Money, Smell Great.

**Not covered.** The "Most popular" rows on house, family and perfumer pages and the Most popular by house tabs. Those pages already list everything below the row.

**Recommended shape.**
- The row keeps its current 10 to 12 cards and gains a final "View all" card: same square as a bottle card, with an arrow and the count ("View all 50").
- The card opens `/lists/[slug]`, a page with the section title, the Men / Women toggle where the section has one, and a two-column grid of up to 50 bottles. Ranked sections keep their #n chips.
- Each list is 40 deeper than today: 50 total.

Why not 50 cards in the row itself: a row shows about two and a half cards per screen, so reaching card 50 takes around twenty swipes, and the home screen would carry roughly 600 bottle images across its sections. The grid page is where a long list is comfortable to scan. If you do want all 50 in the row, it is a one-line change per section and the View all card still works.

**How each list reaches 50.**
| Section | Today | Source of the extra depth |
|---|---|---|
| Most popular right now | 12 | Catalog rank. 50 always available. |
| New this year | 12 | Catalog. 50 available. |
| Top scents men / women, Seasonal, Save Money | 10 | Row shows the rotating 10; the page shows the top 50 in score order. As built: the row still rotates over the top 30, so the rows people see today do not change; only the page reads deeper. |
| Most added to collections | 12 | As many as users have added in 90 days, up to 50. |
| Most shopped this month | 12 | As many as have Buy clicks in 30 days, up to 50. |
| Trending this week | 10 | Activity, up to 50. The feed top-up still only fills a thin row to 10; it never pads the long list. |
| Most searched this week and the other feed rows | 7 today | Limited by the weekly collector file, which holds 7 entries. Shows what exists. Reaching 50 means changing the collector, a separate job. |

**Honesty rule.** A list shows what it has. The View all card appears only when the list holds more bottles than the row shows, and its count is the real count. No padding a "this week" list with bottles that were not searched this week.

**Pro.** Seasonal's page is gated on the server the same way the row is, so the picks never reach a free payload.

**Build notes.**
- One registry, `lib/lists/registry.ts`: slug, title, loader, ranked or not, gendered or not, Pro or not. The home rows and the `/lists/[slug]` page both read it, so a title or rule cannot drift between them.
- `FragranceScroller` and `GenderToggle` get a `viewAll` prop (href and count). As built: the card markup lives once in `components/fragrance-card.tsx` (`FragranceCard`, `ViewAllCard`). Trending this week uses it; the feed rows keep their own card because they also draw unmatched, untappable entries, and append the shared `ViewAllCard`.
- A feed's list page shows only entries that matched a catalog bottle, since an unmatched card has nowhere to go.
- List pages are server rendered and cached 15 minutes, like the rows. Public lists go in the sitemap.
- Copy: card label "View all", count line "50 fragrances". Page back link uses the existing back button.

## Build order

1. View all (registry, card, page, deeper loaders). Biggest surface, no schema change.
2. Save Money, Smell Great (migration 0050 part A, list, placements). Lands in the registry from step 1.
3. Top 5 (migration 0050 part B, API route, strip, sheets, card menu items).

Work goes on a branch, `feat/top5-save-money-view-all`. Main currently has uncommitted email and push changes; those are left alone.

## Decisions to confirm

1. Row length: keep 10 to 12 in the row with 50 on the View all page (recommended), or 50 in the row.
2. Save Money definition: affordable and popular, $60 per 100 ml cap (recommended), or cheaper alternatives to famous bottles.
3. Save Money and Top 5 are free (recommended).
4. Top 5 reordering with arrows, no drag in v1 (recommended).
5. Feed rows ("Most searched this week") stay at their real length until the collector is extended (recommended), or extend the collector as part of this work.

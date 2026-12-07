# Find it nearby: design

Date: 2026-12-06. Status: approved by Josh 2026-12-06 as written (all four recommendations in section 2). Code built 2026-12-06 on `feat/find-nearby`; migration and imports not yet run. "As built" notes at the end mark where the code differs from this draft.
Decision D42, migration 0051, branch `feat/find-nearby`. Plan: `docs/superpowers/plans/2026-12-06-find-nearby.md`.

## 1. What it is

A "Find it nearby" row on the fragrance page. The user shares a location or types a ZIP code and sees the closest stores that carry the house, with distance, directions, and a link to check stock on the retailer's own site.

It answers "where can I go smell or buy this today". It does not claim a bottle is in stock. No source we can use cleanly knows that, so the retailer's page stays the authority, the same way prices are framed in the Buy options.

It fits the locked positioning: it is about the bottle on the page, nothing else.

## 2. Decisions to confirm

Four calls, each with a recommendation.

**A. Where store locations come from. Recommended: our own `stores` table, seeded from All The Places.**

This changes what I said in chat. I suggested Google Places with caching. Google's terms do not allow that: only the place ID may be stored, coordinates for 30 days at most, and results must carry the Google logo. Without caching, a lookup costs 3 to 5 billable calls (one per retailer chain), so the 5,000 free calls cover roughly 1,000 to 1,600 lookups a month and each one after that costs about 10 to 16 cents.

| | Own table (recommended) | Google Places, live |
|---|---|---|
| Cost per lookup | $0 | $0 up to about 1,000 to 1,600 a month, then about $0.10 to $0.16 |
| Speed | One Postgres query | 3 to 5 outside calls |
| Freshness | As of the last import (monthly) | Live, includes opening hours |
| Coverage | Chains we import | Everything, including small boutiques |
| Obligations | None (CC0 data) | Google logo, terms and privacy policy language, no storage |

All The Places publishes store locations for thousands of chains, rebuilt weekly, under a CC0 waiver. I checked its current source: it has collectors for Sephora (US and Canada), Ulta, Macy's, Nordstrom, Bloomingdale's, Neiman Marcus, Saks Fifth Avenue, Dillard's, Belk, Von Maur, Kohl's and JCPenney.

One thing to know before you say yes: All The Places gathers this by reading retailers' public store locator pages. We would be downloading its published files, not scraping anything ourselves, and store addresses are facts rather than creative content. That is a much lighter footing than the Fragrantica data you moved off, but it is not the same as a licence from each retailer. If you want zero grey area, Google Places is the alternative and the rest of this spec still holds with a different data call. I'm not a lawyer.

**B. Plan. Recommended: free, signed-out included.** There is no per-use cost with the own-table route, and every lookup ends next to a Buy link. It is a reason to open the app in a store aisle, not a paywall moment.

**C. Which houses. Recommended: the top 100 houses by catalog popularity first.** You review the stockist list as a CSV before anything is imported. Houses with no stockist rows do not show the section.

**D. Native apps. Recommended: ZIP entry only in the iOS and Android apps for now.** The shells load the live site, and the "Use my location" prompt needs a location permission string in Info.plist and a manifest permission on Android, which means a native build and store review. Web gets both options on day one. The location prompt lands in the apps with the next native build.

## 3. Placement and layout

Directly under the action row (Save, Compare, Buy), above Match score. One full-width row, collapsed by default.

**Collapsed.** Left: "Find it nearby". Under it in Slate: "Stores near you that carry {House}". Right: a chevron. Square corners like everything else. No new card: the row sits between two hairlines the page already uses for sections.

**Expanded, before a location is known.** The row opens in place (same pattern as Buy options, nothing floats over the page).
- Primary button: "Use my location" (web only for now, see D).
- Under it: a ZIP field with a "Search" button. Numeric keypad, 5 digits.
- One line of Slate text: "Your location is used for this search only. We don't save it."

**Expanded, with results.** Up to 3 stores, closest first, with a "Show more" text button when there are more (up to 10).

Each store row:
- Line 1: retailer and store name ("Sephora, South Coast Plaza"), distance on the right ("2.1 mi").
- Line 2: street address and city in Slate.
- Line 3: two text buttons, "Directions" and "Check stock".

Under the list, in Slate: "These stores carry {House}. Not every store has every bottle, so check stock before you go."

A "Change location" text button sits beside the heading once a search has run.

**Remembering.** The last ZIP or the fact that location was allowed is kept in the browser's local storage only, so the section opens straight to results next time. Nothing goes on the user's account.

## 4. Behaviour

- Nothing is requested until the user taps. The browser's location prompt never appears on page load.
- "Directions" opens the device's maps app with the store address as the destination: Apple Maps on iOS, Google Maps everywhere else. Plain links, no API key, no cost.
- "Check stock" goes to that retailer's page for this fragrance when we already have an offer for it in `fragrance_offers`, through the existing `/api/buy/[id]?retailer=` redirect so the click is logged and the affiliate link applies. Otherwise it opens the retailer's site search for the house and fragrance name.
- Search radius is 50 miles. Results are sorted by straight-line distance.
- US only in v1.

## 5. States and copy

| State | Copy |
|---|---|
| Collapsed title | Find it nearby |
| Collapsed subtitle | Stores near you that carry {House} |
| Location button | Use my location |
| ZIP field label | ZIP code |
| ZIP button | Search |
| Privacy line | Your location is used for this search only. We don't save it. |
| Loading (only if over 300 ms) | Three skeleton rows the size of a store row |
| Results heading | Stores that carry {House} |
| Honesty line | These stores carry {House}. Not every store has every bottle, so check stock before you go. |
| Nothing within 50 miles | No stores within 50 miles carry {House}. You can still buy it online. |
| Location blocked | Location is off for Spritz. Enter a ZIP code instead. |
| ZIP not found | That ZIP code didn't match. Check it and try again. |
| Outside the US | Store search covers the US for now. |
| Lookup failed | Couldn't load stores. Try again. |

## 6. Data

**Migration 0051, three tables and one function.**

`stores`: one row per physical store. `retailer` (key, such as `sephora`), `name`, `address`, `city`, `state`, `postal_code`, `country`, `lat`, `lng`, `phone`, `source`, `source_ref`, `updated_at`. Index on (`lat`, `lng`). Public read, service-role write. A few thousand rows.

`house_stockists`: which retailers carry which house. `house_slug` (the existing `houseSlug()` value, since house is free text on `fragrances`), `retailer`, `source_url`, `verified_at`. Every row needs a `source_url`: the retailer's brand page or the brand's own "where to buy" page. No source, no row.

`zip_centroids`: `zip`, `lat`, `lng` from the US Census ZIP code gazetteer file, which is public domain. About 33,000 rows.

`stores_near(house_slug, lat, lng, max_miles, max_rows)`: joins the three, filters by a bounding box, sorts by distance.

Retailer display names and site-search URL templates live in a small config file, `lib/stores/retailers.ts`, not a table, so adding a retailer is a code review rather than a data edit.

**Route.** `GET /api/stores/near?house={slug}&cell={lat,lng}` or `&zip={zip}`. Returns up to 10 stores. Throttled per IP with the existing `checkIpThrottle`. Responses are cacheable for a day because the inputs are coarse (next section).

**Imports, run on your machine like the other scraper jobs.**
- `scripts/import-stores.ts`: downloads the per-retailer files from the latest All The Places build, replaces that retailer's rows in one transaction, and prints a count per retailer. It refuses to write a retailer whose count dropped by more than 20 percent since the last run, so a broken upstream file cannot empty the table (same rule as "no silent partial results").
- `scripts/import-stockists.ts`: loads the reviewed CSV into `house_stockists`.
- Refresh stores monthly. Stores open and close slowly.

**Stockist list.** I draft it for the top 100 houses from brand and retailer pages, with a source URL on every row, and hand it to you as a CSV to review. Known limit: it is house level. Some lines are narrower than the house (Dior's Privée collection, Tom Ford's Private Blend), which is why the honesty line says "carry {House}" and why stock is always the retailer's call. A per-fragrance override can come later if the misses show up in practice.

## 7. Location and privacy

- Precise coordinates stay on the device. The browser rounds them to a cell of about 2 km before calling the route, the server returns the stores around that cell, and the page sorts them by exact distance locally.
- The route does not log coordinates or ZIP codes, and analytics never receive them.
- Nothing is stored on the account or in the database.
- California treats location precise to within 1,850 feet as sensitive personal information. A 2 km cell is deliberately coarser than that. Treat this as design intent to confirm, not legal advice.
- The privacy policy needs one new paragraph covering this. I found no location language in `app/legal/privacy/page.tsx` today. The paragraph ships in the same release.
- When the native prompt is added later: `NSLocationWhenInUseUsageDescription` ("Spritz uses your location to find nearby stores that carry a fragrance."), coarse location only on Android, and an updated privacy label in both stores.

## 8. Analytics

Four events added to `AnalyticsEvent`:
- `nearby_opened` (fragrance id, house)
- `nearby_searched` (method: `geo` or `zip`; result count; nearest distance bucket: under 5, 5 to 15, 15 to 50, none)
- `nearby_directions_clicked` (retailer)
- `nearby_stock_clicked` (retailer, whether the link was an affiliate offer)

What to watch in the first month: the share of fragrance views that open the row, the share of searches that return nothing (a coverage problem), and whether "Check stock" taps add to buy clicks or just move them.

## 9. Not in v1

- Live in-stock status. Revisit as a Pro test on the top 500 only if the numbers above justify paying for it.
- A map view. A list with distances answers the question and avoids a map SDK.
- Independent boutiques and brand-owned stores (Le Labo, Diptyque, Creed). The table supports them; the data is a second pass.
- Countries outside the US.
- The native location prompt (ZIP entry only until the next native build).
- Opening hours and phone tap-to-call.

## 10. Checks before calling it done

- A Costa Mesa ZIP (92626) on a Dior fragrance returns South Coast Plaza stores first.
- A rural ZIP returns the "nothing within 50 miles" state, not an empty box.
- A house with no stockist rows shows no section at all.
- Denying the browser prompt lands on the ZIP field with the "Location is off" line.
- The network tab shows only the rounded cell leaving the browser.
- The import refuses a retailer file that lost more than 20 percent of its stores.
- Signed-out, free and Pro all see the same thing.

## 11. As built (2026-12-06)

- **The route is a POST with a JSON body, not a GET with a query string, and is not CDN cached.** Request URLs land in the host's access logs; a body does not. That keeps the cell and the ZIP out of any log, which is what "we don't save it" promises. The cost is no day-long cache, which a single indexed read does not need.
- **"Check stock" links are worked out on the page, not in the route.** The page already has the bottle's offers, so the route stays about the house and the place only.
- **Two extra messages:** "Enter a 5-digit ZIP code." for a short entry, and "Couldn't get your location. Enter a ZIP code instead." when the device cannot give a position for a reason other than a blocked permission.
- **Import rule for stores with no country in the source:** the store needs a US state as well as a position inside the rough US box, because the box alone takes in Toronto.
- **Stockist list, first pass: Nordstrom and Ulta only, 68 houses, 105 rows.** Nordstrom's fragrance brand directory gave a page per house. Ulta's brand directory backs the Ulta rows. Sephora's directory would not load, and Macy's, Bloomingdale's, Saks, Neiman Marcus, Dillard's, Belk and Von Maur have no directory page I could read, so they have no rows yet ("no source, no row"). Their stores still import; they just match no house until rows are added.
- **Held back on purpose:** niche houses that Nordstrom lists online (Xerjoff, Amouage, Roja, Nasomatto and similar) and the Ulta listings that look like online marketplace brands (Lattafa, Armaf, Afnan, Nishane). A chain-wide row would claim every store carries them. They need a store-level answer first.
- **The Ulta rows are checked against Ulta's all-brands directory, which is not fragrance-specific.** Worth a glance in review.
- **House names in the CSV are my best match to the catalog.** The importer checks every one against the catalog and stops, writing nothing, if any does not match, listing the lines to fix.

## 12. Addendum: select stores, brand-owned stores, more shops nearby

Date: 2026-12-07. Status: approved by Josh 2026-12-07 as written (D43) and built the same day on top of main, uncommitted. Migration 0051 and the imports are still to run. "As built" notes in 12.5.

State going in: the code from sections 1 to 11 is merged to main. Migration 0051 is not applied on the live database (checked 2026-12-07), so the row is hidden everywhere. The stockist list now covers six retailers: Sephora, Ulta, Macy's, Nordstrom, Bloomingdale's and Dillard's, 324 rows across 93 houses, read from each retailer's own fragrance brand list and matched to catalog house names. Saks, Belk, Neiman Marcus and Von Maur still have no rows.

### 12.1 "Select stores" label

**Problem.** 124 verified rows are held in `data/house-stockists-select.csv` because a chain-wide claim would be wrong: Xerjoff is on Nordstrom's site but not in most Nordstrom stores, Creed is at flagship Macy's only. Leaving them out hides real answers for niche houses. Putting them in unlabelled overclaims.

**Design.**
- `house_stockists` gains `coverage`: `most` (default) or `select`.
- The CSV gains an optional fourth column, `coverage`. Blank means `most`. The 124 held rows move into `data/house-stockists.csv` marked `select`, and the second file is deleted.
- Which rows are `select` is a judgment call (mine, from general knowledge of how these houses are distributed). It is one word per line in the CSV, so you can flip any of them in review.
- **Order.** Stores marked `most` come first, closest first. `select` stores follow, closest first. A sure thing 12 miles away is a better first answer than a maybe 2 miles away.
- **On the row.** A `select` store gets one extra line in Slate under the address: "Select stores. Call ahead." When we hold a phone number, a "Call" text button sits with Directions and Check stock. This brings tap-to-call in for these rows only; section 9 left it out.
- The honesty line under the list stays as it is.
- **Migration.** 0051 has not been applied, so the column and the extra return value go into 0051 itself. If you apply 0051 before this is built, it becomes 0052 instead.

### 12.2 Brand-owned stores

**What.** Seven houses in the catalog run their own stores, and All The Places publishes each store list:

| House | Fragrances in catalog | Store list |
|---|---|---|
| Bath & Body Works | 739 | `bath_and_body_works_us` |
| Zara | 127 | `zara` |
| Victoria's Secret | 83 | `victorias_secret` |
| Lush | 70 | `lush` |
| Abercrombie & Fitch | 25 | `abercrombie_and_fitch` |
| Hollister | 25 | `hollister` |
| Aesop | 17 | `aesop` |

**Design.**
- Seven new entries in `lib/stores/retailers.ts`, and seven stockist rows: the house maps to its own stores, coverage `most`, source the brand's own site. No research needed, because the house is the store.
- Nothing changes on the page. A Lush fragrance shows "Lush, Fashion Island" with the same row layout. Aesop keeps its Nordstrom, Macy's and Bloomingdale's rows too.
- **Importer.** Two small additions. The Abercrombie file also contains Abercrombie Kids, so a retailer entry can name the brand it wants and the rest is dropped. Zara, Lush and Aesop are worldwide files; the existing US-only rule already handles that.
- **"Check stock."** It goes to the brand's own site search. Where I cannot confirm a brand's search link, that retailer simply shows no Check stock button rather than a guessed link. Directions always shows.

**Not included.** Chanel, Hermès, Louis Vuitton, Cartier and Bvlgari boutiques. The store data exists and Louis Vuitton fragrance is sold nowhere else, but not every boutique stocks fragrance. They fit the `select` label and can be a follow-up once 12.1 is live. Off-price and warehouse stores stay out: what they stock changes week to week.

### 12.3 "More fragrance shops nearby"

**What.** A text link that opens the maps app searching for perfume stores. It covers independent perfumeries, Perfumania, The Fragrance Outlet and anything else we have no data for.

**Design.**
- **Where.** Under the results and the honesty line, and in the "nothing within 50 miles" state, where it matters most. Not shown before a search has run.
- **What it opens.** After a location search: "perfume store near me". After a ZIP search: "perfume store near 92626". Apple Maps on iOS, Google Maps elsewhere. The link carries no coordinates; the maps app uses its own location permission.
- **Copy.**

| Element | Copy |
|---|---|
| Link | More fragrance shops nearby |
| Line under it | Opens your maps app. These shops may not carry {House}. |

- **Cost and data.** None. No API, nothing stored, nothing new sent to us.
- **Analytics.** One event, `nearby_more_shops_clicked`, with the search method only.
- **Privacy policy.** No change. The paragraph already says Directions opens the maps app under its own policy.

### 12.4 Checks before calling it done

- A Xerjoff fragrance near Costa Mesa lists any `most` store before the first `select` store, and every `select` row shows "Select stores. Call ahead."
- A Bath & Body Works fragrance returns Bath & Body Works stores, and no Abercrombie Kids store appears for an Abercrombie & Fitch fragrance.
- "More fragrance shops nearby" opens Apple Maps on an iPhone and Google Maps on Android and desktop, with no coordinates in the link.
- The link appears in the "nothing within 50 miles" state.
- The importer rejects a `coverage` value other than `most`, `select` or blank.

### 12.5 As built (2026-12-07)

- **No brand-owned store has a "Check stock" button yet.** I could not confirm any of the seven brands' site-search links returns results, so all seven show Directions only, as 12.2 says. Adding one later is a single `search` line in `lib/stores/retailers.ts`.
- **One extra analytics event,** `nearby_call_clicked` (retailer), for the Call button on select rows.
- **The stockist list is now one file:** `data/house-stockists.csv`, 455 rows across 158 houses, 124 of them marked `select`. The old held-back file is in `_to_delete/`.
- **Migration 0051 was edited in place** (coverage column, `stores_near` returns coverage and orders by it, the stockist importer function writes it). It was confirmed unapplied on the live database before the edit.

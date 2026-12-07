# Plan: Find it nearby

Spec: `docs/superpowers/specs/2026-12-06-find-nearby-design.md` (approved by Josh 2026-12-06, D42)
Branch: `feat/find-nearby`, cut from `main`. Web deploy only, no native build.

1. **Data.** `supabase/migrations/0051_find_nearby.sql`
   - `stores`, `house_stockists`, `zip_centroids` (public read, service-role write)
   - `stores_near(p_house_slug, p_lat, p_lng, p_max_miles default 50, p_limit default 10)`: bounding box first, then haversine sort
   - count queries at the bottom of the file (stores per retailer, houses with stockists, ZIP rows)
   - types in `lib/supabase/database.types.ts`
2. **Pure helpers + tests.**
   - `lib/stores/retailers.ts` (key, display name, site-search URL template, All The Places file name)
   - `lib/stores/geo.ts` (round to a 0.02 degree cell, haversine miles, distance label, ZIP check, rough US bounds check)
   - `lib/stores/links.ts` (directions URL per platform, "Check stock" URL: offer redirect when one exists, site search otherwise)
   - `scripts/test-stores.ts` (`npm run test:stores`)
3. **Importers, run on Josh's machine.**
   - `scripts/import-stores.ts`: latest All The Places build per retailer, replace that retailer's rows in one transaction, print counts, refuse a drop of more than 20 percent (`--force` to override on purpose)
   - `scripts/import-zip-centroids.ts`: Census ZIP gazetteer file, one-time
   - `scripts/import-stockists.ts`: reads `data/house-stockists.csv`, rejects any row without a `source_url`, reports houses that match no catalog house
4. **Stockist list.** Draft `data/house-stockists.csv` for the top 100 houses by popularity (house, retailer, source_url), every row backed by the retailer's brand page or the brand's where-to-buy page. Josh reviews it before step 3's import runs.
5. **Route.** `GET /api/stores/near?house=&cell=` or `&zip=`
   - `checkIpThrottle` at 60 a minute
   - no logging of cell or ZIP
   - `Cache-Control: public, s-maxage=86400`
   - returns `{ stores, origin: "cell" | "zip", outsideUs }`, plus each store's "Check stock" URL resolved server-side from `fragrance_offers`
6. **UI.** `components/find-nearby.tsx` (client), mounted in `app/fragrance/[id]/page.tsx` under the action row
   - the page passes `houseSlug`, house name, fragrance id and `hasStockists` (server check, so the row never renders for a house with no rows)
   - collapsed row, in-place expand, the states and copy from spec section 5
   - "Use my location" hidden when `isNativeApp()`; ZIP only there
   - exact distance sorted on the device; last ZIP or "location allowed" in local storage only
   - skeleton rows only after 300 ms
   - square corners, existing hairlines, on the spacing scale
7. **Analytics.** Four events added to `AnalyticsEvent` in `lib/analytics.ts`: `nearby_opened`, `nearby_searched`, `nearby_directions_clicked`, `nearby_stock_clicked`. No coordinates or ZIP in any property.
8. **Privacy policy.** One paragraph under "What we collect" in `app/legal/privacy/page.tsx`: location is used for a single store search, rounded before it leaves the device, never saved.
9. **Verify.** Typecheck, `npm run test:stores`, `next build`, then the seven checks in spec section 10 on the dev server.
10. **Record.** D42 in `docs/build/decisions.md`, then the hand-off to Josh.

## Josh's steps, in order

1. Review `data/house-stockists.csv`.
2. Apply migration 0051.
3. Run `import-zip-centroids`, `import-stores`, `import-stockists`, and paste the counts.
4. Push the branch. The row stays hidden until `house_stockists` has rows, so the code is safe to deploy before the data.

## Order of work

Steps 1, 2, 5, 6, 7 and 8 need nothing from Josh and can be built and verified against fixture data first. Step 4 is research and runs alongside. Step 3's scripts are written with the code but only run after the CSV is reviewed.

## Later, not in this plan

Native location prompt with the next native build (`@capacitor/geolocation`, `NSLocationWhenInUseUsageDescription`, coarse location on Android, store privacy labels). Brand-owned and independent boutiques. Live stock test for Pro.

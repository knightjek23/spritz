# Find a fragrance: design

Date: 2026-12-11. Status: approved by Josh 2026-12-11 ("Let's build"), with the two changes in section 9. Code built 2026-12-11 in the working tree on `main`, not committed; migration 0053 not yet run.
Decision D45, migration 0053. Mockups: `docs/superpowers/specs/find-a-fragrance-mockups/`.

## 1. What it is

A "Find a fragrance" section where the user filters the catalog by gender, house, family and notes, then opens a list of the bottles that fit. Notes take more than one entry, so "frankincense, myrrh, patchouli" is one search.

It sits in two places:

- **Home (signed-in feed):** directly under "Based on what you wear" and its Try next list, above Seasonal suggestions.
- **Library:** directly under the four Browse cards, above Most popular.

It fits the locked positioning. It is a way into the library, not a recommendation engine.

## 2. Decisions to confirm

Five calls, each with a recommendation. The mockups show the recommended version of each.

**A. Where results show. Recommended: their own page, `/find`.**
The section on Home and Library holds the filters and one button. The button opens `/find` with the filters in the URL. Results on their own page means Back returns to the same list, the link can be shared, and Home and Library don't grow by fifty rows mid-scroll. The button shows the live count ("Show 5 fragrances") so the tap is never a guess.
The alternative is results opening inside the section. It saves one tap and loses the three things above.

**B. How several notes combine. Recommended: every note required, close matches listed after.**
Bottles carrying all the picked notes come first. When three or more notes are picked, bottles missing exactly one follow under "Close matches", each showing which note it lacks (same struck-through chips keyword search already uses).
Why: in the local scrape files (13,344 bottles; the live catalog will differ a little) frankincense + myrrh + patchouli matches 5 bottles with all three and 153 with two. All-only reads as a thin result. Any-of returns 3,737, which is mostly "has patchouli".
With two notes there is no close-match group, because missing one of two is half the request.

**C. How the other filters combine. Recommended:**
- **Gender:** pick one or more. Exact: Masculine alone does not include Unisex. Pick both to get both. (Catalog split in the scrape files: 5,770 unisex, 5,071 feminine, 2,502 masculine.)
- **House:** pick one or more. A bottle from any picked house counts.
- **Family:** pick one or more. A bottle must sit in every picked family (Amber + Spicy means both).
- Across groups everything must hold: gender and house and family and notes.

**D. Plan. Recommended: free, signed-out included.**
It costs nothing per use and every result leads to a fragrance page with a Buy link. On Library it shows to everyone. On Home it shows on the signed-in feed only, since that is where "Based on what you wear" lives. The signed-out marketing home stays as it is.

**E. Family list. Recommended: the app's 17 families, first 8 showing.**
Same families as `/families` (Citrus through Fougere), not the raw accords. Eight show in two rows, "9 more" opens the rest, and any picked family always shows. This keeps the section about one screen tall on Home.

## 3. The section

No card around it. It sits on the page like Seasonal or Top scents: heading, one line, then four labelled groups and a button.

- **Heading:** "Find a fragrance". Under it: "Filter the catalog by gender, house, family and notes."
- **Gender:** three equal buttons. Selected is emerald with cream text, the same as the Men / Women toggle.
- **House:** a field. Typing shows up to 6 matching houses with their bottle count. Picking one adds it as a chip inside the field.
- **Family:** chips, as in E.
- **Notes:** a field that works like House. Typing shows up to 6 notes with their bottle count. Enter or a comma adds the top match. Pasting "frankincense, myrrh, patchouli" adds all three. A word that matches no note stays in the field with "No note called that."
  Help line: "Add as many as you like. Commas work too: frankincense, myrrh, patchouli."
- **Button:** full width, emerald.
  - No filters: "Find fragrances" (opens `/find` with the filters open).
  - With filters: "Show 5 fragrances", updated about a third of a second after each change.
  - Nothing matches: "No matches. Remove a filter" and the button does nothing.
- **Clear all:** text button beside the heading, only when something is picked.

Each note is its own note, the same rule the note pages follow. Frankincense is not Incense and not Olibanum. A note chip finds exactly the bottles its note page lists.

## 4. The results page (`/find`)

- "The library" eyebrow, "Find a fragrance" heading.
- The active filters as removable chips. Removing one reloads the list.
- "Edit filters" opens the full section in place. "Clear all" beside it.
- Count line: "5 fragrances with all 3 notes", or "128 fragrances" when no notes are picked.
- Rows are the same rows as the note and family pages: bottle, name, house and year. Ordered by popularity.
- "Close matches" group as in B, with a line saying how many.
- "See more" loads 50 at a time with "Showing 50 of 129", same as the note pages.
- **Nothing matches:** "Nothing matches all four." with "Remove a filter above to widen the search." When dropping a single filter would give results, it names the one that gives the most ("Dropping Aquatic gives 6 fragrances.").
- **Load failure:** the rows already showing stay. "Couldn't load. Try again" in place of the button.

## 5. How it is built

- **Migration 0053:** one new function, `find_fragrances_filtered(genders, house_slugs, families, notes, limit, offset)`. No table changes. It reuses `house_slug()` and `normalize_family()`, so house and family matching cannot drift from the house and family pages. Returns the slim row the list renders, how many notes each bottle matched, the all-notes count and the close-match count.
- **Server:** `lib/find.ts` turns the URL into the function's inputs. Note names go through the same resolver as the note pages, so spelling variants and trademark marks are covered.
- **Routes:** `GET /api/find` (a page of results, or just the count for the button) and `GET /api/find/suggest` (house and note suggestions, from the indexes search already keeps in memory). Both public, cached at the edge, rate limited like `/api/search`.
- **Components:** `components/find-fragrance.tsx` (the section), `components/find-results.tsx`, `app/find/page.tsx`.
- **Edits to existing files:** one line each in `app/library/page.tsx` and `components/for-you-feed.tsx`, an optional limit on `findNotes` and `findHouses`, and the new function's types in `database.types.ts`.
- **Analytics:** `find_searched {genders, houses, families, notes, results}` and `find_result_opened {position, close_match}`.
- **Native apps:** no build needed. The shells load the live site.

## 6. What Josh does after the build

1. `npm run db:migrate` (0053) before the push. Until it runs the section shows but every search fails, so migrate first.
2. Commit and push. I leave git to you, as usual on this repo.

## 7. Not in this version

Sorting options, price or season filters, saving a search, and perfumer as a filter (Pro only today). Each can be added to the same function later.

## 8. About the mockups

They are drawn with the app's own Tailwind config, `globals.css`, fonts and textures, at 390 px wide. Bottles show the outlined placeholder because the mockups have no access to the photo URLs. The fragrances and counts are real, from the local scrape files. "Dropping Aquatic gives 6 fragrances" is an illustrative number.

## 9. Changes Josh made before approving, and how it was built

Josh reworked the Figma frames on 2026-12-11 and approved the design as the frames then stood. Two things changed from sections 2 and 3.

**9.1 Notes pills.** Under the Notes field sit pills for the 8 most common notes in the catalog. "More notes" opens the next 20 (28 in all) and becomes "Fewer notes". Picking a pill adds the note to the field as a token, and removing the token unpicks the pill. The list is read from the catalog (most bottles first), so it follows the data. If the catalog can't be read, the list as it stood at launch shows instead.

**9.2 Pill colours.** Family and note pills carry their catalogued colour from `lib/swatches.ts`, the same colours the pills on fragrance pages use. A picked pill keeps its colour 10% darker with a 1px ink outline. Gender has no catalogued colour, so a picked gender pill stays emerald with cream text. Pills are 32px tall.

**As built, where it differs from the draft above:**

- **Family link:** closed it reads "9 more", open it reads "Fewer families". A picked family always shows.
- **Limits:** 8 notes and 6 houses per search. At the limit the help line says so.
- **Count line:** two notes reads "with both notes", three or more "with all 3 notes".
- **No bottle has every note:** when three or more notes are picked and none has them all, the button reads "Show 124 close matches" and the page opens on the close matches with "No bottle carries all 3 notes. These come closest."
- **Count can't load:** the button reads "Show fragrances" and still works.
- **Edit filters on /find:** the panel opens above the list and edits a draft. The list changes when the button is pressed. Removing a chip changes it at once.
- **/find with no filters:** opens with the panel showing.
- **Search engines:** `/find` is marked noindex, follow. The filter combinations are effectively endless and every bottle, note, family and house already has its own page.
- **Not built:** the list does not remember "See more" rows when you come back to it from a bottle (the note and family lists do). It reloads the first 50.
- **Analytics:** `find_searched` carries `surface` (home, library or find). `find_result_opened` carries `fragrance_id`, `position` and `close_match`.

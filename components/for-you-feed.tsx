// Signed-in home feed — "For you" recommendations grounded in the user's
// own collection.
//
// Layout order (after Josh's pass on Session 01 follow-up):
//   0. "What are you wearing today?" (passed in as `wearing`; client
//      component, see components/wearing-today) — first thing on the page.
//   1. Primary CTAs (Library / Scan / Search) — same trio as the
//      marketing home, so the signed-in and signed-out home stay
//      consistent at the top of the page.
//   2. "Based on what you wear" header + seed names.
//   3. Try next — fragrances close to ones the user owns.
//   3a. Find a fragrance — filter the catalog by gender, house, family
//       and notes (D45). Directly under the "Based on what you wear" block.
//   4. Trending this week — general what's-hot pulse.
//   5. Save you money — curated/AI dupes pulled from their set.
//   6. Quiet explore footer — by note / by house / by family.
//
// Server Component — no interactivity here, just static-ish render
// against pre-computed recommendation data. All data fetching happens
// in lib/recommendations.ts and is passed in.

import Link from "next/link";
import { cleanBottleImageUrl } from "@/lib/bottle-image";
import { BottleImage } from "@/components/bottle-image";
import type { Recommendations } from "@/lib/recommendations";
import { houseSlug } from "@/lib/houses";
import { TrendingSection } from "./trending-section";
import { TrendingFeeds } from "./trending-feeds";
import { SeasonalSuggestions } from "./seasonal-suggestions";
import { SaveMoney } from "./save-money";
import { FindFragranceSection } from "./find-fragrance-section";
import { SaleBanner } from "./sale-banner";
import {
  MostAddedToCollection,
  MostClickedToBuy,
  PopularOnFragrantica,
} from "./trending-db-sections";

export function ForYouFeed({
  data,
  wearing,
}: {
  data: Recommendations;
  wearing?: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-md px-6 pt-4 pb-10">
      {/* 0. Today's wear prompt — above everything, since it is the one
            thing the user does on the home screen rather than reads. */}
      {wearing}

      {/* 0a. New Year price. Renders nothing unless the sale is on and this
            person would really be charged it. */}
      <SaleBanner />

      {/* 1. Primary CTAs — Library (primary), Scan (secondary),
            Search (tertiary text link). Mirrors components/marketing-home
            so signed-in and signed-out users see the same entry trio at
            the top of the page. Each entry carries a spritz-rise-N
            stagger so the page settles in from below on first paint
            (same animation as the marketing home, kept consistent). */}
      <div className="flex flex-col items-stretch mb-6">
        {/* Primary: the Library tab. Secondary: scan. */}
        <Link
          href="/library"
          className="spritz-rise spritz-rise-1 w-full text-center bg-emerald text-cream py-4 rounded-2xl font-medium tracking-wide mb-3 hover:bg-emerald/90 transition"
        >
          Browse the library
        </Link>
        <Link
          href="/scan"
          className="spritz-rise spritz-rise-2 w-full text-center border border-ink/15 text-ink py-4 rounded-2xl font-medium tracking-wide mb-3 hover:bg-ink/5 transition"
        >
          Scan a bottle
        </Link>
        <Link
          href="/search"
          className="spritz-rise spritz-rise-3 text-center text-sm text-slate hover:text-ink underline underline-offset-4 py-2 transition"
        >
          Or search by name
        </Link>
      </div>

      {/* 2. "Based on what you wear" header — sits between the CTAs and
            the personalized recs so the user reads CTAs, then learns why
            the next section exists, then sees the recs. */}
      <header className="spritz-rise spritz-rise-4 mb-6">
        <p className="font-mono text-xs uppercase tracking-widest text-slate mb-1">
          For you
        </p>
        <h1 className="font-display text-4xl leading-[0.95]">
          Based on what you wear.
        </h1>
        {data.seeds.length > 0 && (
          <p className="text-sm text-slate mt-3 leading-relaxed">
            Today, built from{" "}
            {data.seeds.map((s, i) => (
              <span key={s.id}>
                {i > 0 ? (i === data.seeds.length - 1 ? " and " : ", ") : ""}
                <span className="text-ink font-medium">{s.name}</span>
              </span>
            ))}
            .
            {data.profile.notes.length > 0 && (
              <>
                {" "}
                The thread: {data.profile.notes.slice(0, 3).join(", ")}.
              </>
            )}
          </p>
        )}
      </header>

      {/* 3. Try next — personalized similars. Right below the header so
            the cause-and-effect ("based on your shelf" → "here's what
            we found") is one read. */}
      {data.similar.length > 0 ? (
        <section className="mb-6">
          <h2 className="font-display text-2xl mb-1">Try next</h2>
          <p className="text-sm text-slate mb-4">
            Bottles that share notes and family with today&apos;s three. A new set every day.
          </p>
          <ul className="space-y-2">
            {data.similar.map(({ fragrance: f, similarity, becauseOf, sharedNotes }) => (
              <li key={f.id}>
                <Link
                  href={`/fragrance/${f.id}`}
                  className="flex items-center gap-3 px-3 py-3 rounded-xl bg-paper border border-ink/10 hover:brightness-95 transition"
                >
                  <div className="shrink-0 w-12 h-16 relative">
                    <BottleImage
                      src={f.bottle_image_url}
                      house={f.house}
                      name={f.name}
                      sizes="48px"
                      className="object-contain mix-blend-multiply"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium truncate">{f.name}</div>
                    <div className="text-xs text-slate truncate">
                      {f.house}
                      {f.year ? ` · ${f.year}` : ""}
                    </div>
                    {/* "shares: bergamot, vetiver" says WHY in the user's own
                        terms; fall back to the seed name when the overlap
                        is in the vector but not in a named note. */}
                    {sharedNotes.length > 0 ? (
                      <div className="text-[11px] text-slate mt-1 truncate">
                        <span className="font-mono uppercase tracking-wider text-[9px] text-slate">
                          shares:{" "}
                        </span>
                        {sharedNotes.join(", ")}
                      </div>
                    ) : becauseOf.length > 0 ? (
                      <div className="text-[11px] text-slate mt-1 truncate">
                        <span className="font-mono uppercase tracking-wider text-[9px] text-slate">
                          if you like:{" "}
                        </span>
                        {becauseOf.slice(0, 2).join(", ")}
                      </div>
                    ) : null}
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-slate">
                    {Math.round(similarity * 100)}%
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section className="mb-6 rounded-xl border border-dashed border-ink/15 p-6 text-center">
          <p className="text-sm text-slate mb-3 leading-relaxed">
            We need a bit more catalog coverage to surface strong matches for
            your shelf yet.
          </p>
          <Link
            href="/search"
            className="inline-block px-4 py-2 rounded-lg bg-emerald text-cream text-sm font-medium hover:bg-emerald/90 transition"
          >
            Browse the catalog
          </Link>
        </section>
      )}

      {/* 3a. Find a fragrance: the user's own search, right under the
            recommendations built for them (D45). */}
      <FindFragranceSection surface="home" />

      {/* 3b. Seasonal Suggestions — timely, not personal, so it sits
            after the personalized recs and before the general pulse.
            Strictly in-season; self-hides when empty. */}
      <SeasonalSuggestions />

      {/* 3c. Save money, smell great: catalog-wide affordable picks and
            known alternatives. The personal version (dupes for this
            user's own bottles) is section 5 below. */}
      <SaveMoney variant="compact" />

      {/* 4. Trending this week — general pulse. Sits below the
            personalized recs because it's hierarchically less relevant
            to a signed-in user with their own shelf to work from.
            Self-hides if no scan data. */}
      <TrendingFeeds variant="compact" />
      <TrendingSection variant="compact" />
      {/* First-party + catalog-derived pulses (live Supabase queries). */}
      <MostAddedToCollection variant="compact" />
      <MostClickedToBuy variant="compact" />
      <PopularOnFragrantica variant="compact" />

      {/* 5. Save you money — curated/AI dupes for the user's collection. */}
      {data.cheaperDupes.length > 0 && (
        <section className="mb-6">
          <h2 className="font-display text-2xl mb-1">Save you money</h2>
          <p className="text-sm text-slate mb-4">
            Community-known dupes for the bottles you already wear.
          </p>
          <ul className="space-y-3">
            {data.cheaperDupes.map(({ forFragrance, dupe }, i) => (
              <li
                key={`${dupe.house}-${dupe.name}-${i}`}
                className="rounded-xl border border-ink/10 px-4 py-3 bg-cream/40"
              >
                <div className="flex items-baseline justify-between gap-3 mb-1">
                  <div className="min-w-0">
                    <p className="font-mono text-[10px] uppercase tracking-widest text-slate">
                      <Link
                        href={`/house/${houseSlug(dupe.house)}`}
                        className="hover:text-ink transition"
                      >
                        {dupe.house}
                      </Link>
                    </p>
                    <p className="font-display text-lg leading-tight">{dupe.name}</p>
                  </div>
                  {dupe.similarity && (
                    <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-wider bg-brass/40 text-ink">
                      {dupe.similarity}
                    </span>
                  )}
                </div>
                {dupe.note && (
                  <p className="text-sm text-ink/80 leading-relaxed mt-2">
                    {dupe.note}
                  </p>
                )}
                <p className="font-mono text-[10px] uppercase tracking-widest text-slate mt-3 pt-2 border-t border-ink/5">
                  alternative to{" "}
                  <Link
                    href={`/fragrance/${forFragrance.id}`}
                    className="text-ink hover:underline normal-case font-sans tracking-normal"
                  >
                    {forFragrance.name}
                  </Link>
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 6. Quiet explore footer — by-note / by-house / by-family. My
            shelf joins this row too so signed-in users still have a
            direct entry into /collection without it stealing CTA real
            estate. */}
      <section className="pt-6 border-t border-ink/10">
        <p className="font-mono text-xs uppercase tracking-widest text-slate mb-3">
          Explore the library
        </p>
        <div className="grid grid-cols-4 gap-2 text-xs">
          <Link
            href="/notes"
            className="text-center px-2 py-2 rounded-lg bg-paper border border-ink/10 hover:brightness-95 transition"
          >
            By note
          </Link>
          <Link
            href="/houses"
            className="text-center px-2 py-2 rounded-lg bg-paper border border-ink/10 hover:brightness-95 transition"
          >
            By house
          </Link>
          <Link
            href="/families"
            className="text-center px-2 py-2 rounded-lg bg-paper border border-ink/10 hover:brightness-95 transition"
          >
            By family
          </Link>
          <Link
            href="/collection"
            className="text-center px-2 py-2 rounded-lg bg-paper border border-ink/10 hover:brightness-95 transition"
          >
            My shelf
          </Link>
        </div>
      </section>
    </div>
  );
}

// Home — branches on auth + collection emptiness.
//
//   Signed-out OR signed-in with no `own` items → MarketingHome
//     (static, SEO-friendly, two big CTAs).
//   Signed-in with at least one `own` fragrance → ForYouFeed
//     (personalized recommendations grounded in their shelf).
//
// Server Component. NOTE: because this page calls auth(), Next renders it
// per-request (a route-level `revalidate` would be silently ignored —
// auth() reads request headers, which opts the route out of static/ISR).
// The render itself is cheap, though: every data surface MarketingHome
// touches (trending feeds, trending RPC, catalog scrollers) is wrapped in
// unstable_cache, so an anonymous request is an auth check plus cache
// reads — not the 30-50 Supabase round trips it used to be.
//
// Note: SEO crawlers never see the personalized variant — they hit the
// route without auth cookies, so they always get MarketingHome. The page
// remains indexable.

import { auth } from "@clerk/nextjs/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRecommendations } from "@/lib/recommendations";
import { ownedBottles, wearDays, wearHistory } from "@/lib/wear-log";
import { ForYouFeed } from "@/components/for-you-feed";
import { HomeIntro } from "@/components/home-intro";
import { MarketingHome } from "@/components/marketing-home";
import { WearingToday } from "@/components/wearing-today";

export default async function HomePage() {
  const { userId } = auth();

  // Not signed in → marketing. Skip the Supabase round-trip entirely.
  if (!userId) {
    return (
      <HomeIntro account={null}>
        <MarketingHome />
      </HomeIntro>
    );
  }

  // Side by side: the wear prompt doesn't need the recommendations.
  const [recs, wear] = await Promise.all([getRecommendations(userId), wearData(userId)]);

  // Signed in but no `own` items yet (skipped onboarding, hasn't saved
  // anything from a scan) → still show the marketing home. They can do
  // /welcome again from there if they want a guided start.
  if (recs.ownedCount === 0) {
    return (
      <HomeIntro account={userId}>
        <MarketingHome />
      </HomeIntro>
    );
  }

  // "What are you wearing today?" needs the Owned shelf and any entries
  // from the last couple of days (the client picks its local day; see
  // components/wearing-today).
  const { owned, recent, days } = wear;

  return (
    <HomeIntro account={userId}>
      <ForYouFeed
        data={recs}
        wearing={<WearingToday owned={owned} recent={recent} days={days} />}
      />
    </HomeIntro>
  );
}

async function wearData(clerkUserId: string) {
  const { data } = await createAdminClient()
    .from("users")
    .select("id")
    .eq("clerk_user_id", clerkUserId)
    .maybeSingle();
  if (!data) return { owned: [], recent: [], days: [] };
  const [owned, recent, days] = await Promise.all([
    ownedBottles(data.id),
    recentWear(data.id),
    wearDays(data.id),
  ]);
  return { owned, recent, days };
}

/** Entries from UTC yesterday onward: covers every local "today" on earth. */
async function recentWear(appUserId: string) {
  const since = new Date(Date.now() - 36 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const all = await wearHistory(appUserId, 50);
  return all.filter((e) => e.wornOn >= since);
}

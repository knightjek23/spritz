// /account — signed-in user settings.
//
// Server Component for the read side (pulls plan, email, member-since,
// collection size, scan count from Supabase). Interactive bits — manage
// subscription redirect, sign out — live in components/account-actions.
//
// Auth-gated: redirects to /sign-in if the user isn't signed in.
//
// What's here:
//   - Plan card (Free / Pro) with manage-or-upgrade CTA
//   - Usage stats (collection size, scans this month)
//   - Account info (email, member since)
//   - Account actions (manage profile in Clerk, sign out)
//   - Manage account: account deletion. Required IN-APP by App Store
//     Guideline 5.1.1(v) for any app supporting account creation. The public
//     page at /support/delete-account is Google Play's separate requirement
//     and does not satisfy Apple's.
//
// What's intentionally NOT here:
//   - Identity / password / 2FA — Clerk has a hosted page for that. We
//     link out instead of reimplementing it.

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { auth, currentUser } from "@clerk/nextjs/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { RateSpritzRow } from "@/components/rate-spritz-row";
import { PushSettings } from "@/components/push-settings";
import { GenderSetting } from "@/components/gender-setting";
import { getUserGender } from "@/lib/user-gender";
import { SignOutButton, DeleteAccountSection } from "@/components/account-actions";
import { PlanActions } from "@/components/plan-actions";
import { daysLogged } from "@/lib/wear-log";
import { trialEndLabel, trialStateFrom } from "@/lib/trial";

export const metadata: Metadata = {
  title: "Account",
  robots: { index: false }, // user-specific, sign-in walled
};

// Don't cache — plan + usage stats should be fresh on every visit.
export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const { userId } = auth();
  if (!userId) redirect("/sign-in");

  const supabase = createAdminClient();

  // Three independent lookups, side by side. The app user record is the
  // source of truth for plan + stripe linkage.
  const [clerkUser, { data: appUser }, gender] = await Promise.all([
    currentUser(),
    supabase
      .from("users")
      .select("id, plan, stripe_customer_id, is_lifetime, pro_source, created_at, trial_ends_at, trial_used_at")
      .eq("clerk_user_id", userId)
      .maybeSingle(),
    getUserGender(),
  ]);
  const email = clerkUser?.emailAddresses[0]?.emailAddress ?? "Not set";

  const plan = (appUser?.plan ?? "free") as "free" | "pro";
  const isLifetime = appUser?.is_lifetime ?? false;
  const memberSince = appUser?.created_at ?? null;
  const hasStripeCustomer = !!appUser?.stripe_customer_id;
  const proSource = appUser?.pro_source ?? null;
  const trial = trialStateFrom(appUser);

  // Usage stats — collection size + scans in the trailing 30 days. Both
  // are cheap count queries; index-served at our scale.
  const [{ count: collectionCount }, { count: scanCount30d }, wearDays] = await Promise.all([
    supabase
      .from("collection_items")
      .select("id", { count: "exact", head: true })
      .eq("user_id", appUser?.id ?? ""),
    supabase
      .from("scan_events")
      .select("id", { count: "exact", head: true })
      .eq("user_id", appUser?.id ?? "")
      .gte(
        "created_at",
        new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
      ),
    appUser ? daysLogged(appUser.id) : Promise.resolve(0),
  ]);

  return (
    <div className="mx-auto max-w-md px-6 pt-4 pb-10">
      <header className="mb-6">
        <p className="font-mono text-xs uppercase tracking-widest text-slate">
          Account
        </p>
        <h1 className="font-display text-4xl mt-2 leading-[0.95]">Settings</h1>
      </header>

      {/* Plan card */}
      <section className="mb-6">
        <div
          className={`rounded-2xl p-6 ${
            plan === "pro"
              ? "border-2 border-emerald bg-emerald/5"
              : "border border-ink/15 bg-cream"
          }`}
        >
          <div className="flex items-baseline justify-between mb-4">
            <div>
              <p className="font-mono text-xs uppercase tracking-widest text-slate">
                Current plan
              </p>
              <h2 className="font-display text-3xl mt-1">
                {plan === "pro" ? "Spritz Pro" : "Free"}
              </h2>
            </div>
            {plan === "pro" && (
              <span className="px-2 py-1 rounded-full bg-emerald text-cream text-[10px] font-mono uppercase tracking-wider">
                {isLifetime
                  ? "Lifetime"
                  : trial.endsAt
                    ? `Trial · ${trial.daysLeft === 0 ? "last day" : `${trial.daysLeft} day${trial.daysLeft === 1 ? "" : "s"} left`}`
                    : "Active"}
              </span>
            )}
          </div>

          {plan === "pro" ? (
            <>
              <p className="text-sm text-slate mb-5 leading-relaxed">
                {trial.endsAt
                  ? `Your free trial is running. Your monthly plan starts ${trialEndLabel(trial.endsAt)} unless you cancel before then.`
                  : "AI-generated dupes, full editorial library, expanded similar-fragrance results, and unlimited collection."}
              </p>
              <PlanActions
                plan="pro"
                isLifetime={isLifetime}
                proSource={proSource}
                hasStripeCustomer={hasStripeCustomer}
              />
            </>
          ) : (
            <>
              <p className="text-sm text-slate mb-5 leading-relaxed">
                You&apos;re on the free plan. Pro unlocks AI dupes, full
                library depth, and an unlimited collection.
              </p>
              <PlanActions
                plan="free"
                isLifetime={false}
                proSource={proSource}
                hasStripeCustomer={hasStripeCustomer}
              />
            </>
          )}
        </div>
      </section>

      {/* Usage */}
      <section className="mb-6">
        <p className="font-mono text-xs uppercase tracking-widest text-slate mb-3">
          Usage
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-ink/10 p-4">
            <p className="font-display text-3xl">{collectionCount ?? 0}</p>
            <p className="text-xs text-slate mt-1">
              In collection
              {plan === "free" && (
                <span className="block mt-0.5 text-[10px] font-mono uppercase tracking-wider">
                  of 10 free cap
                </span>
              )}
            </p>
          </div>
          <div className="rounded-xl border border-ink/10 p-4">
            <p className="font-display text-3xl">{scanCount30d ?? 0}</p>
            <p className="text-xs text-slate mt-1">
              Scans
              <span className="block mt-0.5 text-[10px] font-mono uppercase tracking-wider">
                last 30 days
              </span>
            </p>
          </div>
        </div>
      </section>

      {/* Fragrance history — what they logged from the home prompt */}
      <section className="mb-6">
        <p className="font-mono text-xs uppercase tracking-widest text-slate mb-3">
          Fragrance history
        </p>
        <Link
          href="/account/history"
          className="flex items-center justify-between rounded-2xl border border-ink/15 px-4 py-4 text-ink hover:bg-ink/5 transition"
        >
          <span>
            {wearDays === 0
              ? "Nothing logged yet"
              : `${wearDays} day${wearDays === 1 ? "" : "s"} logged`}
          </span>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden className="shrink-0 text-slate">
            <path d="M6 3.5L10.5 8L6 12.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>
        <p className="mt-2 text-xs text-slate leading-relaxed">
          What you wore, by day. Logged from the top of the home screen.
        </p>
      </section>

      {/* Account info */}
      <section className="mb-6">
        <p className="font-mono text-xs uppercase tracking-widest text-slate mb-3">
          Account
        </p>
        <dl className="rounded-xl border border-ink/10 divide-y divide-ink/5">
          <div className="flex items-baseline justify-between px-4 py-3 gap-3">
            <dt className="font-mono text-[10px] uppercase tracking-widest text-slate shrink-0">
              Email
            </dt>
            <dd className="text-sm text-ink truncate text-right">{email}</dd>
          </div>
          {memberSince && (
            <div className="flex items-baseline justify-between px-4 py-3 gap-3">
              <dt className="font-mono text-[10px] uppercase tracking-widest text-slate shrink-0">
                Member since
              </dt>
              <dd className="text-sm text-ink">
                {new Date(memberSince).toLocaleDateString(undefined, {
                  year: "numeric",
                  month: "long",
                })}
              </dd>
            </div>
          )}
        </dl>
        <p className="mt-3 text-xs text-slate">
          Need to change your email or password? Use the{" "}
          <span className="text-emerald">profile button</span> in the top-right
          of any page (powered by Clerk).
        </p>
      </section>

      {/* Suggestions for: the gender asked at sign-up, changeable here (D46) */}
      <GenderSetting initial={gender?.gender ?? null} />

      {/* Notifications — native shell only, renders nothing on the web */}
      <PushSettings />

      {/* Rate Spritz — native shell only */}
      <RateSpritzRow />

      {/* Manage account */}
      <section className="mb-4">
        <p className="font-mono text-xs uppercase tracking-widest text-slate mb-3">
          Manage account
        </p>
        <div className="space-y-3">
          <SignOutButton />
          <DeleteAccountSection
            isPro={plan === "pro"}
            hasWebSubscription={hasStripeCustomer}
          />
        </div>
        <p className="mt-3 text-xs text-slate leading-relaxed">
          Deleting is permanent. What it covers, what we keep, and how long it
          takes is on{" "}
          <Link
            href="/support/delete-account"
            className="text-emerald underline underline-offset-2"
          >
            the deletion page
          </Link>
          .
        </p>
      </section>

      {/* Footer note — feedback / support */}
      <p className="mt-10 text-center text-xs font-mono uppercase tracking-widest text-slate">
        Questions?{" "}
        <Link href="/support" className="text-emerald">
          Support
        </Link>
      </p>
    </div>
  );
}

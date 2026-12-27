// POST /api/stripe/checkout
// Body: { plan: "monthly" | "annual" }
// Creates a Stripe Checkout session for Pro and returns the URL.

import { NextResponse } from "next/server";
import { z } from "zod";
import { auth, currentUser } from "@clerk/nextjs/server";
import type Stripe from "stripe";
import { stripe, STRIPE_PRICES } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureAppUser } from "@/lib/users";
import { SALE } from "@/lib/sale";
import { webSale } from "@/lib/sale-server";

export const runtime = "nodejs";
// Force dynamic rendering — this route depends on env vars (Stripe key,
// Clerk session) that aren't available during static analysis. Without
// this, Next 14's build step can pull the module into "Collecting page
// data" and trigger Stripe initialization.
export const dynamic = "force-dynamic";

const Body = z.object({ plan: z.enum(["monthly", "annual", "lifetime"]) });

/**
 * On the last day, a checkout page left open must not honour the sale price
 * the next day. Stripe's default is 24 hours and its minimum is 30 minutes.
 */
function saleSessionExpiry(now = Date.now()): { expires_at?: number } {
  const end = Date.parse(SALE.endsAt);
  if (end - now >= 24 * 60 * 60 * 1000) return {};
  return { expires_at: Math.floor(Math.max(end, now + 31 * 60 * 1000) / 1000) };
}

export async function POST(req: Request) {
  try {
  const { userId } = auth();
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const json = await req.json().catch(() => null);
  const parsed = Body.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  const clerkUser = await currentUser();
  const email = clerkUser?.emailAddresses[0]?.emailAddress;

  // ensureAppUser backfills the users row if the Clerk webhook missed it.
  // Previously a freshly-signed-up user trying to upgrade would 404 here
  // with no recovery path — Session 01 "can't unlock Pro" symptom.
  const appUser = await ensureAppUser(userId);
  if (!appUser) {
    return NextResponse.json({ error: "user_provision_failed" }, { status: 500 });
  }

  // New Year sale (lib/sale.ts): a lower first year on Annual, decided by the
  // same function that told the page what to show.
  const sale =
    parsed.data.plan === "annual"
      ? webSale(req.headers, {
          email: clerkUser?.primaryEmailAddress?.emailAddress ?? email,
          pro: appUser.plan === "pro",
        })
      : null;
  // During the sale, never sell a second plan to someone who already has Pro.
  if (parsed.data.plan === "annual" && SALE.web && appUser.plan === "pro") {
    return NextResponse.json({ error: "already_pro" }, { status: 409 });
  }

  // Look up or create Stripe customer
  const supabase = createAdminClient();
  let customerId = appUser.stripe_customer_id ?? null;

  // Verify any stored customer actually exists in the CURRENT Stripe mode.
  // Test and live are separate namespaces, so an ID created under one key
  // 404s under the other ("No such customer … exists in live mode but a test
  // mode key was used") — and the same happens if a customer was deleted in
  // the dashboard. In any of those cases, drop the stale ID and mint a fresh
  // one below so checkout self-heals instead of throwing.
  if (customerId) {
    try {
      const existing = await stripe.customers.retrieve(customerId);
      if ((existing as { deleted?: boolean }).deleted) customerId = null;
      else if (!(existing as Stripe.Customer).metadata?.posthog_person_distinct_id) {
        // Backfill customers created before PostHog revenue tracking.
        await stripe.customers.update(customerId, {
          metadata: { posthog_person_distinct_id: userId },
        });
      }
    } catch {
      customerId = null;
    }
  }

  if (!customerId) {
    const customer = await stripe.customers.create({
      email: email ?? undefined,
      // posthog_person_distinct_id ties Stripe revenue to the PostHog person.
      metadata: { clerk_user_id: userId, posthog_person_distinct_id: userId },
    });
    customerId = customer.id;
    await supabase
      .from("users")
      .update({ stripe_customer_id: customerId })
      .eq("id", appUser.id);
  }

  const plan = parsed.data.plan;
  const priceId =
    plan === "lifetime"
      ? STRIPE_PRICES.pro_lifetime
      : plan === "annual"
        ? STRIPE_PRICES.pro_annual
        : STRIPE_PRICES.pro_monthly;
  if (!priceId) {
    return NextResponse.json({ error: "stripe_price_not_configured" }, { status: 500 });
  }

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const successUrl = `${baseUrl}/collection?upgraded=1`;
  const cancelUrl = `${baseUrl}/pricing`;

  let session: Stripe.Checkout.Session;
  if (plan === "lifetime") {
    // Lifetime is a ONE-TIME payment ($89), not a subscription — so
    // mode: "payment", no trial, no subscription_data. The webhook grants
    // permanent Pro (sets is_lifetime) on checkout.session.completed when
    // mode === "payment". metadata is stamped on both the session and the
    // payment intent so the entitlement is traceable either way.
    session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: successUrl,
      cancel_url: cancelUrl,
      allow_promotion_codes: true,
      metadata: { clerk_user_id: userId, plan: "lifetime" },
      payment_intent_data: { metadata: { clerk_user_id: userId, plan: "lifetime" } },
    });
  } else {
    // 7-day free trial on the MONTHLY plan only (pricing decision 2026-07-13).
    // A trial on annual would auto-convert to a $29.99 charge (a "surprise
    // bill"); on monthly the worst-case auto-charge is $4.99. Annual bills its
    // known $29.99 upfront. The webhook treats `trialing` as Pro, so
    // entitlement flips on the moment the trial starts.
    session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: successUrl,
      cancel_url: cancelUrl,
      // Stripe refuses a session that has both a discount and the promo-code box.
      ...(sale
        ? {
            discounts: [{ coupon: sale.coupon }],
            custom_text: {
              submit: {
                message: `${sale.offer.first} for your first year, then ${sale.offer.regular} a year, charged automatically until you cancel. Cancel anytime from your Spritz account page.`,
              },
            },
            ...saleSessionExpiry(),
          }
        : { allow_promotion_codes: true }),
      subscription_data: {
        metadata: { clerk_user_id: userId, ...(sale ? { sale_id: SALE.id } : {}) },
        ...(plan === "monthly" ? { trial_period_days: 7 } : {}),
      },
    });
  }

  return NextResponse.json({ url: session.url });
  } catch (err) {
    // Without this, any thrown error (missing STRIPE_SECRET_KEY, a Stripe
    // "No such price" from a test/live mismatch, a Supabase failure, etc.)
    // becomes an opaque empty 500 and the client dies on `res.json()`.
    // Return the real message so it's visible in the Network tab.
    console.error("[stripe checkout] failed:", err);
    return NextResponse.json(
      {
        error: "checkout_failed",
        message: err instanceof Error ? err.message : String(err),
      },
      { status: 500 },
    );
  }
}

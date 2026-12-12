// "Save money, smell great": crowd favorites that cost less, plus known
// alternatives to pricier bottles, with a Men / Women toggle. Pro only.
// Server half: loads both sides once and hands them to the client toggle.
// Rotates every 3 days (lib/discovery/lists). Hides when both sides are
// empty, which is also what happens until migration 0050 is applied.
//
// Pro gate (2026-12-06), same as Seasonal Suggestions: free and signed-out
// users see the heading with the standard locked state (ProLocked: 7-day
// trial CTA, plus "Already Pro? Sign in" when signed out). The check runs
// BEFORE the lists load, so the picks never reach a non-Pro page payload.
//
// Cards carry a third line: "Alternative to <bottle>" for an alternative,
// "From $38" when the price is a live retailer offer. An estimated price
// is never shown as a figure.

import { getSaveMoney, getSaveMoneyAll } from "@/lib/discovery/lists";
import { isProUser } from "@/lib/entitlement";
import { ProLocked } from "./pro-locked";
import { ProGateTracker } from "./pro-gate-tracker";
import { GenderToggle } from "./gender-toggle";
import { preferredSide } from "@/lib/user-gender";

export const SAVE_MONEY_HEADING = "Save money, smell great";
export const SAVE_MONEY_SUBLINE = "Crowd favorites that cost less, and close alternatives to the pricey ones.";
export const SAVE_MONEY_LOCKED_BODY =
  "Well-loved bottles that cost less, and close alternatives to the pricey ones, for men and women. Refreshed every few days. Pro feature.";

export async function SaveMoney({ variant = "default" }: { variant?: "default" | "compact" }) {
  if (!(await isProUser())) {
    return (
      <section className={variant === "compact" ? "mt-6 mb-6" : "w-full mt-6"}>
        <h2 className="font-display text-2xl px-1 mb-2">{SAVE_MONEY_HEADING}</h2>
        <div className="px-1">
          <ProLocked feature="save_money" body={SAVE_MONEY_LOCKED_BODY} />
        </div>
        <ProGateTracker feature="save_money" state="locked" />
      </section>
    );
  }

  const [men, women, menAll, womenAll] = await Promise.all([
    getSaveMoney("men"),
    getSaveMoney("women"),
    getSaveMoneyAll("men"),
    getSaveMoneyAll("women"),
  ]);
  return (
    <GenderToggle
      heading={SAVE_MONEY_HEADING}
      subline={SAVE_MONEY_SUBLINE}
      men={men}
      women={women}
      compact={variant === "compact"}
      viewAll={{ href: "/lists/save-money", men: menAll.length, women: womenAll.length }}
      initialSide={(await preferredSide()) ?? undefined}
    />
  );
}

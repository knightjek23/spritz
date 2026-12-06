// "Save money, smell great": crowd favorites that cost less, plus known
// alternatives to pricier bottles, with a Men / Women toggle. Free for
// everyone. Server half: loads both sides once and hands them to the
// client toggle. Rotates every 3 days (lib/discovery/lists). Hides when
// both sides are empty, which is also what happens until migration 0050
// is applied.
//
// Cards carry a third line: "Alternative to <bottle>" for an alternative,
// "From $38" when the price is a live retailer offer. An estimated price
// is never shown as a figure.

import { getSaveMoney, getSaveMoneyAll } from "@/lib/discovery/lists";
import { GenderToggle } from "./gender-toggle";

export const SAVE_MONEY_HEADING = "Save money, smell great";
export const SAVE_MONEY_SUBLINE = "Crowd favorites that cost less, and close alternatives to the pricey ones.";

export async function SaveMoney({ variant = "default" }: { variant?: "default" | "compact" }) {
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
    />
  );
}

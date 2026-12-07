// Server-side reads for "Find it nearby" (D42).

import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";

/** Whether any retailer is on file for this house. The fragrance page
 *  calls this so the row never renders for a house we cannot answer for.
 *
 *  Any failure reads as "no": before migration 0051 is applied the table
 *  does not exist, and the row should simply stay hidden. */
export const houseHasStockists = cache(async (houseSlug: string): Promise<boolean> => {
  if (!houseSlug) return false;
  try {
    const supabase = createAdminClient();
    const { count, error } = await supabase
      .from("house_stockists")
      .select("retailer", { count: "exact", head: true })
      .eq("house_slug", houseSlug);
    if (error) return false;
    return (count ?? 0) > 0;
  } catch {
    return false;
  }
});

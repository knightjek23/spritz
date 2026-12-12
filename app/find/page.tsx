// /find — results for a Find a fragrance search (D45).
//
// The filters ride in the URL (lib/find-shared.ts):
//   /find?g=masculine,unisex&h=amouage&f=amber&n=frankincense,myrrh,patchouli
// The server resolves them, loads the first page and hands both to
// FindResults, which owns the list from there. With no filters the page
// opens with the filter panel showing.
//
// Not indexed: the filter combinations are effectively endless and every
// bottle and facet already has its own indexable page.

import type { Metadata } from "next";
import { FindResults } from "@/components/find-results";
import { createAdminClient } from "@/lib/supabase/admin";
import { findPage, parseFindParams, popularNotes, resolveFilters, bestRemoval } from "@/lib/find";
import { EMPTY_FILTERS, filterCount, type FindFilters, type FindResponse } from "@/lib/find-shared";

export const metadata: Metadata = {
  title: "Find a fragrance · Spritz",
  description: "Filter the Spritz catalog by gender, house, family and notes.",
  robots: { index: false, follow: true },
};

export default async function FindPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const notes = await popularNotes();

  let filters: FindFilters = EMPTY_FILTERS;
  let page: FindResponse | null = null;
  try {
    const supabase = createAdminClient();
    filters = await resolveFilters(parseFindParams(searchParams), supabase);
    if (filterCount(filters) > 0) {
      const first = await findPage(filters, 0, supabase);
      const nothing = first.exact + first.close === 0;
      page = { ...first, suggestion: nothing ? await bestRemoval(filters, supabase).catch(() => null) : null };
    }
  } catch {
    // FindResults shows "The list didn't load" with a retry when filters
    // are set and the page is null.
    page = null;
  }

  return (
    <div className="mx-auto max-w-md px-6 pt-4 pb-12">
      {/* Keyed by the query so a new URL starts from the server's data. */}
      <FindResults
        key={JSON.stringify(searchParams)}
        initialFilters={filters}
        initialPage={page}
        popularNotes={notes}
      />
    </div>
  );
}

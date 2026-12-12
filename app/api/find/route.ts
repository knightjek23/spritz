// GET /api/find?g=&h=&f=&n=            a page of results (50), ?offset=N for the next
// GET /api/find?count=1&g=&h=&f=&n=    just the counts, for the "Show 5 fragrances" button
//
// Find a fragrance (D45). Public catalog data, same as the note and family
// pages, so no auth. Filters ride in the query string (lib/find-shared.ts);
// the work is in lib/find.ts and migration 0053.
//
// An empty first page also carries the one filter whose removal leaves
// the most bottles, so the page can say "Dropping Aquatic gives 6".

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkIpThrottle, clientIp } from "@/lib/rate-limit";
import { bestRemoval, findCounts, findPage, parseFindParams, resolveFilters } from "@/lib/find";
import { filterCount, type FindCounts, type FindResponse } from "@/lib/find-shared";

export const runtime = "nodejs";

// Anonymous and the same for everyone with the same filters, so the CDN
// can absorb repeats. Five minutes matches the note and family lists.
const CACHE_HEADERS = { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" };

export async function GET(req: Request) {
  // Each call is a scan of the catalog; the count fires as filters change.
  if (!checkIpThrottle(`find:${clientIp(req)}`, 120)) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }
  const url = new URL(req.url);
  const supabase = createAdminClient();
  try {
    const filters = await resolveFilters(parseFindParams(url.searchParams), supabase);

    if (url.searchParams.get("count") === "1") {
      const counts: FindCounts = filterCount(filters) === 0 ? { exact: 0, close: 0 } : await findCounts(filters, supabase);
      return NextResponse.json(counts, { headers: CACHE_HEADERS });
    }

    if (filterCount(filters) === 0) {
      const empty: FindResponse = { rows: [], exact: 0, close: 0, suggestion: null };
      return NextResponse.json(empty, { headers: CACHE_HEADERS });
    }

    const offset = Number(url.searchParams.get("offset") ?? "0");
    const page = await findPage(filters, offset, supabase);
    const nothing = page.exact + page.close === 0 && !(offset > 0);
    const body: FindResponse = {
      ...page,
      suggestion: nothing ? await bestRemoval(filters, supabase).catch(() => null) : null,
    };
    return NextResponse.json(body, { headers: CACHE_HEADERS });
  } catch {
    return NextResponse.json({ error: "find_failed" }, { status: 500 });
  }
}

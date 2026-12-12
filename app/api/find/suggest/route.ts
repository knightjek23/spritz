// GET /api/find/suggest?kind=note&q=patch
// GET /api/find/suggest?kind=house&q=amou
//
// Typeahead for the House and Notes fields in Find a fragrance (D45). Up to
// six matches with their bottle counts, from the same in-memory indexes the
// search typeahead uses (lib/search-notes.ts, lib/search-houses.ts), so a
// name that works in search works here.

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkIpThrottle, clientIp } from "@/lib/rate-limit";
import { findHouses } from "@/lib/search-houses";
import { findNotes } from "@/lib/search-notes";
import { displayCase, type FindSuggestHit } from "@/lib/find-shared";

export const runtime = "nodejs";

const CACHE_HEADERS = { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" };
const LIMIT = 6;

export async function GET(req: Request) {
  if (!checkIpThrottle(`find-suggest:${clientIp(req)}`, 240)) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }
  const url = new URL(req.url);
  const kind = url.searchParams.get("kind");
  const q = url.searchParams.get("q")?.trim() ?? "";
  if ((kind !== "note" && kind !== "house") || q.length < 2) {
    return NextResponse.json({ hits: [] as FindSuggestHit[] }, { headers: CACHE_HEADERS });
  }
  const supabase = createAdminClient();
  const hits: FindSuggestHit[] =
    kind === "note"
      ? (await findNotes(q, supabase, LIMIT)).map((n) => ({ slug: n.slug, label: displayCase(n.name), count: n.count }))
      : (await findHouses(q, supabase, LIMIT)).map((h) => ({ slug: h.slug, label: h.name, count: h.count }));
  return NextResponse.json({ hits }, { headers: CACHE_HEADERS });
}

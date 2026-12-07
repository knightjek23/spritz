// POST /api/stores/near
//   { house: "<house slug>", cell: "33.68,-117.92" }   or
//   { house: "<house slug>", zip: "92626" }
//
// The closest stores that carry a house, for "Find it nearby" on the
// fragrance page (D42). Free, signed-out included.
//
// POST with a JSON body rather than GET with a query string, on purpose:
// request URLs land in the host's access logs and a body does not. The
// spec's promise is that a location is used for one search and not kept,
// so the cell and the ZIP stay out of the URL. The cost is no CDN cache,
// which this does not need: it is one indexed Postgres read.
//
// The cell is already coarse (about 2 km, rounded in the browser) and
// parseCell snaps anything finer back onto the grid, so this route never
// handles a precise position. Nothing here is logged or stored.

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkIpThrottle, clientIp } from "@/lib/rate-limit";
import type { NearbyResponse, NearbyStore } from "@/lib/stores/types";
import { CELL_SLACK_MILES, MAX_MILES, inUsBounds, isZip, parseCell, type Point } from "@/lib/stores/geo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

// The page shows at most 10. A few extra come back because the page
// re-sorts by exact distance, which can reorder stores near the cut.
const FETCH_LIMIT = 15;

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: NO_STORE });
}

export async function POST(req: Request) {
  if (!checkIpThrottle(`stores-near:${clientIp(req)}`, 60)) {
    return fail("rate_limited", 429);
  }

  let body: { house?: unknown; cell?: unknown; zip?: unknown };
  try {
    body = await req.json();
  } catch {
    return fail("bad_request", 400);
  }

  const house = typeof body.house === "string" ? body.house.trim() : "";
  if (!/^[a-z0-9-]{1,80}$/.test(house)) return fail("bad_request", 400);

  const supabase = createAdminClient();
  let point: Point | null = null;
  // A cell centre can sit up to about a mile from the person, so widen the
  // search to keep stores near the 50 mile edge. A ZIP is the search point
  // itself and needs no slack.
  let slack = 0;

  if (typeof body.zip === "string") {
    if (!isZip(body.zip)) return fail("zip_not_found", 404);
    const { data, error } = await supabase
      .from("zip_centroids")
      .select("lat, lng")
      .eq("zip", body.zip)
      .maybeSingle();
    if (error) return fail("lookup_failed", 500);
    if (!data) return fail("zip_not_found", 404);
    point = { lat: data.lat, lng: data.lng };
  } else if (typeof body.cell === "string") {
    point = parseCell(body.cell);
    if (!point) return fail("bad_request", 400);
    if (!inUsBounds(point)) {
      const out: NearbyResponse = { stores: [], outsideUs: true };
      return NextResponse.json(out, { headers: NO_STORE });
    }
    slack = CELL_SLACK_MILES;
  } else {
    return fail("bad_request", 400);
  }

  const { data, error } = await supabase.rpc("stores_near", {
    p_house_slug: house,
    p_lat: point.lat,
    p_lng: point.lng,
    p_max_miles: MAX_MILES + slack,
    p_limit: FETCH_LIMIT,
  });
  if (error) return fail("lookup_failed", 500);

  const out: NearbyResponse = { stores: (data ?? []) as NearbyStore[], outsideUs: false };
  return NextResponse.json(out, { headers: NO_STORE });
}

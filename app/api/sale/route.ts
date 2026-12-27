// GET /api/sale → { annual: { first, regular } | null }
//
// The website's first-year Annual price for this visitor, or null. Asked
// only on the web and only while a sale could be on (lib/sale-client.ts).
// The apps never call it: their price comes from the store.

import { NextResponse } from "next/server";
import { currentUser } from "@clerk/nextjs/server";
import { isProUser } from "@/lib/entitlement";
import { webSale } from "@/lib/sale-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await currentUser().catch(() => null);
  const email = user?.primaryEmailAddress?.emailAddress ?? null;
  const pro = user ? await isProUser() : false;
  const sale = webSale(req.headers, { email, pro });
  return NextResponse.json(
    { annual: sale?.offer ?? null },
    { headers: { "cache-control": "private, no-store" } },
  );
}

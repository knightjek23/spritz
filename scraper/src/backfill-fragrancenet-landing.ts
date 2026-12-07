// Fill fragrance_offers.landing_url for FragranceNet offers (migration 0052).
//
// WHY
//   FragranceNet Buy taps used to land on a text search, because the feed's
//   legacy product link 301s and that redirect drops impact.com's im_ref
//   click id. A deeplink that lands on the CURRENT product URL keeps it
//   (tested 2026-12-07). scrape-fragrancenet.ts already cached that URL for
//   every offer page it fetched, as final_url in data/fragrancenet/pages/.
//
// INPUT
//   * data/fragrancenet/pages/<fragrance_id>.json  (local cache, no fetching)
//   * fragrance_offers rows where retailer is FragranceNet (read from the DB,
//     also on a dry run, so the SKU check uses the offer as it is today)
//
// AN OFFER GETS A LANDING ONLY WHEN
//   * its cached page loaded (HTTP 200),
//   * the page is a product page: https://www.fragrancenet.com/(perfume|
//     cologne|fragrances)/..., and
//   * the page's "#<sku>" equals the SKU in the offer's current feed link.
//     Offers repointed after the page was cached (fix-fragrancenet-offers)
//     fail this and keep the search link until the page is refetched.
//   Anything else gets landing_url = null, which also clears a stale one.
//   The app repeats the last two checks at click time (lib/affiliate.ts,
//   fragranceNetLanding); keep the two in step.
//
// SAFE BY DEFAULT
//   * Dry run unless --write. A dry run prints coverage and saves the plan.
//   * The plan CSV keeps the old landing_url, so a write can be undone.
//   * Exits non-zero, writing nothing, if the offer read is incomplete.
//
// Usage (run from scraper/):
//   pnpm backfill:fragrancenet-landing           # dry run: coverage + CSV
//   pnpm backfill:fragrancenet-landing --write   # apply
//
// Run it again after every FragranceNet feed refresh or offer fix, once
// `pnpm scrape:fragrancenet --refresh` has recached the changed pages.

import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const WRITE = args.includes("--write");
const TAG = "[backfill:fragrancenet-landing]";

// ---------------------------------------------------------------------------
// Pure helpers (exported for testing). Mirror lib/affiliate.ts.
// ---------------------------------------------------------------------------

const PRODUCT_PATH = /^\/(perfume|cologne|fragrances)\/[^?#]+$/;

/** SKU of a FragranceNet feed link: the last all-digit segment of its murl path. */
export function offerSku(productUrl: string): string | null {
  try {
    const outer = new URL(productUrl);
    const murl = outer.searchParams.get("murl");
    const segs = new URL(murl ?? productUrl).pathname.split("/").filter(Boolean);
    const last = segs[segs.length - 1] ?? "";
    return /^\d+$/.test(last) ? last : null;
  } catch {
    return null;
  }
}

export type Reason =
  | "ok"
  | "no_cached_page"
  | "page_not_200"
  | "not_a_product_page"
  | "page_has_no_sku"
  | "offer_has_no_sku"
  | "sku_mismatch";

export interface CachedPage {
  final_url: string | null;
  http_status: number | string | null;
}

/** The landing_url an offer should have, and why. */
export function decide(
  productUrl: string,
  page: CachedPage | undefined,
): { landing: string | null; reason: Reason } {
  if (!page) return { landing: null, reason: "no_cached_page" };
  if (String(page.http_status) !== "200" || !page.final_url) return { landing: null, reason: "page_not_200" };
  let u: URL;
  try {
    u = new URL(page.final_url);
  } catch {
    return { landing: null, reason: "not_a_product_page" };
  }
  if (u.protocol !== "https:" || u.hostname !== "www.fragrancenet.com" || !PRODUCT_PATH.test(u.pathname)) {
    return { landing: null, reason: "not_a_product_page" };
  }
  const pageSku = /^#(\d+)$/.exec(u.hash)?.[1];
  if (!pageSku) return { landing: null, reason: "page_has_no_sku" };
  const sku = offerSku(productUrl);
  if (!sku) return { landing: null, reason: "offer_has_no_sku" };
  if (sku !== pageSku) return { landing: null, reason: "sku_mismatch" };
  return { landing: `${u.origin}${u.pathname}#${pageSku}`, reason: "ok" };
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

interface OfferRow {
  id: string;
  fragrance_id: string;
  retailer: string;
  product_url: string;
  landing_url: string | null;
}

const csvCell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

async function main() {
  for (const k of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]) {
    if (!process.env[k]) {
      console.error(`${TAG} missing ${k} in scraper/.env`);
      process.exit(1);
    }
  }
  const supabase: SupabaseClient<any, "public", any> = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );

  const dataDir = path.resolve("data");
  const pagesDir = path.join(dataDir, "fragrancenet", "pages");

  console.log("--- Spritz: FragranceNet direct product links ---");
  console.log(`  mode: ${WRITE ? "WRITE" : "dry run (no DB writes)"}`);

  // 1. Cached pages.
  let files: string[] = [];
  try {
    files = (await fs.readdir(pagesDir)).filter((f) => f.endsWith(".json"));
  } catch {
    /* handled below */
  }
  if (files.length === 0) {
    console.error(`${TAG} no cached pages in ${pagesDir}. Run \`pnpm scrape:fragrancenet\` first.`);
    process.exit(1);
  }
  const pages = new Map<string, CachedPage>();
  let unreadable = 0;
  for (const f of files) {
    try {
      const j = JSON.parse(await fs.readFile(path.join(pagesDir, f), "utf8"));
      pages.set(String(j.fragrance_id ?? f.replace(/\.json$/, "")), {
        final_url: j.final_url ?? null,
        http_status: j.http_status ?? null,
      });
    } catch {
      unreadable++;
    }
  }
  console.log(`  cached pages: ${pages.size}${unreadable ? ` (${unreadable} unreadable, skipped)` : ""}`);

  // 2. Every FragranceNet offer, paged. The total comes from a count query
  //    so a short read is caught rather than quietly backfilling a subset.
  const { count: expected, error: countErr } = await supabase
    .from("fragrance_offers")
    .select("id", { count: "exact", head: true })
    .ilike("retailer", "fragrancenet");
  if (countErr || expected == null) {
    console.error(`${TAG} could not count offers: ${countErr?.message ?? "no count"}`);
    process.exit(1);
  }
  const offers: OfferRow[] = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("fragrance_offers")
      .select("id, fragrance_id, retailer, product_url, landing_url")
      .ilike("retailer", "fragrancenet")
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) {
      const hint = /landing_url/.test(error.message)
        ? " The landing_url column is missing: run `npm run db:migrate` in the repo root first (migration 0052)."
        : "";
      console.error(`${TAG} offer read failed: ${error.message}.${hint}`);
      process.exit(1);
    }
    offers.push(...((data ?? []) as OfferRow[]));
    if (!data || data.length < PAGE) break;
  }
  if (offers.length !== expected) {
    console.error(`${TAG} read ${offers.length} of ${expected} offers. Stopping: nothing written.`);
    process.exit(1);
  }
  console.log(`  FragranceNet offers: ${offers.length} of ${expected} read`);

  // 3. Plan.
  const reasons: Record<string, number> = {};
  const plan = offers.map((o) => {
    const d = decide(o.product_url, pages.get(o.fragrance_id));
    reasons[d.reason] = (reasons[d.reason] ?? 0) + 1;
    const change =
      d.landing === (o.landing_url ?? null) ? "unchanged" : d.landing ? "set" : "clear";
    return { o, ...d, change };
  });
  const direct = plan.filter((p) => p.landing).length;
  const toSet = plan.filter((p) => p.change === "set");
  const toClear = plan.filter((p) => p.change === "clear");

  console.log(`\n  Coverage`);
  console.log(`    direct product link: ${direct} of ${offers.length} (${((direct / Math.max(1, offers.length)) * 100).toFixed(1)}%)`);
  console.log(`    stays on search:     ${offers.length - direct}`);
  for (const [r, n] of Object.entries(reasons).sort((a, b) => b[1] - a[1])) {
    if (r !== "ok") console.log(`      ${r}: ${n}`);
  }
  console.log(`\n  Changes: ${toSet.length} to set, ${toClear.length} to clear, ${plan.length - toSet.length - toClear.length} unchanged`);

  // 4. Plan CSV (also the undo record).
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const csvFile = path.join(dataDir, `fragrancenet-landing-${WRITE ? "write" : "dry"}-${stamp}.csv`);
  const header = ["fragrance_id", "offer_id", "reason", "change", "new_landing_url", "old_landing_url", "product_url", "write_error"];
  const lines = [header.join(",")];

  // 5. Write.
  let written = 0;
  let writeErrors = 0;
  const errorFor = new Map<string, string>();
  if (WRITE) {
    const todo = [...toSet, ...toClear];
    const CONCURRENCY = 8;
    let next = 0;
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        while (next < todo.length) {
          const p = todo[next++];
          const { error } = await supabase
            .from("fragrance_offers")
            .update({ landing_url: p.landing })
            .eq("id", p.o.id);
          if (error) {
            writeErrors++;
            errorFor.set(p.o.id, error.message);
          } else {
            written++;
          }
        }
      }),
    );
  }
  for (const p of plan) {
    lines.push(
      [p.o.fragrance_id, p.o.id, p.reason, p.change, p.landing, p.o.landing_url, p.o.product_url, errorFor.get(p.o.id)]
        .map(csvCell)
        .join(","),
    );
  }
  await fs.writeFile(csvFile, lines.join("\n") + "\n", "utf8");
  console.log(`  plan saved: ${path.relative(process.cwd(), csvFile)}`);

  if (WRITE) {
    console.log(`\n  Written: ${written} of ${toSet.length + toClear.length}${writeErrors ? `, ${writeErrors} FAILED (see write_error in the CSV)` : ""}`);
    if (writeErrors) process.exit(1);
  } else {
    console.log(`\n  Apply with: pnpm backfill:fragrancenet-landing --write`);
  }
}

if (process.argv[1] && /backfill-fragrancenet-landing\.(ts|js|mjs)$/.test(process.argv[1])) {
  main().catch((e) => {
    console.error(`${TAG} failed:`, e);
    process.exit(1);
  });
}

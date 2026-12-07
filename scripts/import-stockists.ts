// Load the reviewed stockist list for Find it nearby (D42):
//   npm run import:stockists                dry run, prints what it would do
//   npm run import:stockists -- --write     replace house_stockists with the file
//
// Reads data/house-stockists.csv: house,retailer,source_url,coverage
//   house       the house as it is named in the catalog ("Dior")
//   retailer    a key from lib/stores/retailers.ts ("sephora")
//   source_url  the page that shows this retailer carries the house
//   coverage    blank or "most" when most of the retailer's stores carry
//               the house; "select" when only some do (the page then says
//               "Select stores. Call ahead." and lists the store last)
//
// The file is the whole truth: --write replaces the table with it in one
// transaction, so removing a line removes the stockist.
//
// No silent partial results. The run stops, writing nothing, if any row
// has an unknown retailer, a missing or non-https source, or a house that
// matches nothing in the catalog (a typo would otherwise sit in the table
// matching no fragrance page forever). Fix the file and run again.
//
// Needs .env.local (Supabase URL + service key) and migration 0051.

import fs from "node:fs";
import { houseSlug } from "../lib/slugs";
import { parseCoverage, parseCsv, type Coverage } from "../lib/stores/import";
import { retailerByKey } from "../lib/stores/retailers";
import { flag, serviceClient } from "./lib-env";

const FILE = "data/house-stockists.csv";
const WRITE = flag("write");

async function main() {
  if (!fs.existsSync(FILE)) {
    console.error(`${FILE} not found. Run this from the repo root.`);
    process.exit(1);
  }
  const [header, ...lines] = parseCsv(fs.readFileSync(FILE, "utf8"));
  const head = header?.join(",").toLowerCase();
  if (head !== "house,retailer,source_url" && head !== "house,retailer,source_url,coverage") {
    console.error(`${FILE} must start with the header: house,retailer,source_url,coverage`);
    process.exit(1);
  }

  const supabase = serviceClient();
  const { data: houses, error } = await supabase.rpc("list_catalog_houses", { p_limit: 20000 });
  if (error) {
    console.error(`Could not read the catalog's houses: ${error.message}`);
    process.exit(1);
  }
  const catalog = new Set((houses ?? []).map((h: { slug: string }) => h.slug));

  const problems: string[] = [];
  const rows = new Map<
    string,
    { house_slug: string; retailer: string; source_url: string; coverage: Coverage }
  >();
  lines.forEach((cols, i) => {
    const line = i + 2;
    const [house = "", retailer = "", source = "", coverageRaw = ""] = cols;
    const coverage = parseCoverage(coverageRaw);
    if (!coverage) problems.push(`line ${line}: coverage must be blank, "most" or "select"`);
    const slug = houseSlug(house);
    if (!slug) problems.push(`line ${line}: no house`);
    else if (!catalog.has(slug)) problems.push(`line ${line}: "${house}" matches no house in the catalog`);
    if (!retailerByKey(retailer)) problems.push(`line ${line}: unknown retailer "${retailer}"`);
    if (!/^https:\/\/\S+$/.test(source)) problems.push(`line ${line}: source_url must be an https link`);
    const key = `${slug}|${retailer}`;
    if (rows.has(key)) problems.push(`line ${line}: "${house}" at ${retailer} is listed twice`);
    rows.set(key, { house_slug: slug, retailer, source_url: source, coverage: coverage ?? "most" });
  });

  const list = [...rows.values()];
  const houseCount = new Set(list.map((r) => r.house_slug)).size;
  const selectCount = list.filter((r) => r.coverage === "select").length;
  console.log(
    `${lines.length} lines: ${list.length} stockist rows across ${houseCount} houses (${selectCount} marked select).`,
  );

  const perRetailer = new Map<string, number>();
  for (const r of list) perRetailer.set(r.retailer, (perRetailer.get(r.retailer) ?? 0) + 1);
  for (const [k, n] of [...perRetailer].sort((a, b) => b[1] - a[1])) console.log(`  ${k.padEnd(16)} ${n} houses`);

  if (problems.length > 0) {
    console.error(`\n${problems.length} problem(s). Nothing written:`);
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  if (list.length === 0) {
    console.error("\nThe file has no rows. Nothing written.");
    process.exit(1);
  }
  if (!WRITE) {
    console.log("\nDry run, no problems found. Add --write to load it.");
    return;
  }

  const { data, error: writeError } = await supabase.rpc("replace_house_stockists", { p_rows: list });
  if (writeError) {
    console.error(`\nWrite failed, table unchanged: ${writeError.message}`);
    process.exit(1);
  }
  console.log(`\nDone. house_stockists now holds ${data} rows. Fragrance pages pick it up within the hour.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

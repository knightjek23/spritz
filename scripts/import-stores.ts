// Refresh the store list for Find it nearby (D42):
//   npm run import:stores                  dry run, prints counts, writes nothing
//   npm run import:stores -- --write       replace each retailer's stores
//   npm run import:stores -- --write --only=sephora
//   npm run import:stores -- --write --force     accept a large drop on purpose
//   npm run import:stores -- --write --only=macys --run=2026-09-12-13-32-21
//                                                 use one named weekly build
//
// --run exists because a collector can have a bad week. Macy's file held
// 397 US stores on 2026-09-12 and between 0 and 282 in the builds after
// it. Build ids are listed at https://data.alltheplaces.xyz/runs/history.json.
//
// Source: All The Places (https://www.alltheplaces.xyz), which publishes
// store locations per chain under a CC0 waiver. We download its published
// files; nothing here visits a retailer's site. One file per retailer:
//   https://data.alltheplaces.xyz/runs/latest/output/<spider>.geojson
//
// Each retailer is replaced on its own, in one transaction
// (replace_retailer_stores), so a failure leaves that retailer's old rows
// in place.
//
// No silent partial results: a retailer whose file is empty, fails to
// load, or has lost more than 20 percent of its stores since the last
// import is NOT written, is listed at the end, and makes the run exit 1.
// An upstream collector breaking should never quietly empty the map.
//
// Needs .env.local (Supabase URL + service key) and migration 0051.
// Run monthly. Stores open and close slowly.

import zlib from "node:zlib";
import { RETAILERS } from "../lib/stores/retailers";
import { storeFromFeature, type StoreRow } from "../lib/stores/import";
import { flag, option, serviceClient } from "./lib-env";

const WRITE = flag("write");
const FORCE = flag("force");
const ONLY = option("only");
const RUN = option("run");
const MAX_DROP = 0.2;

async function download(spider: string): Promise<unknown[]> {
  const url = RUN
    ? `https://alltheplaces-data.openaddresses.io/runs/${RUN}/output/${spider}.geojson`
    : `https://data.alltheplaces.xyz/runs/latest/output/${spider}.geojson`;
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  let buf = Buffer.from(await res.arrayBuffer());
  // Some builds serve the file gzipped without saying so in the headers.
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf);
  const body = buf.toString("utf8").trim();
  if (!body) return [];

  // A FeatureCollection, or one feature per line.
  try {
    const parsed = JSON.parse(body) as { features?: unknown[] } | unknown[];
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed.features)) return parsed.features;
  } catch {
    /* fall through to line-delimited */
  }
  const features: unknown[] = [];
  for (const line of body.split("\n")) {
    const t = line.trim().replace(/,$/, "");
    if (!t.startsWith('{"type":"Feature"') && !t.startsWith('{"type": "Feature"')) continue;
    try {
      features.push(JSON.parse(t));
    } catch {
      /* a broken line is counted as dropped by the caller */
    }
  }
  return features;
}

async function main() {
  const supabase = serviceClient();
  const retailers = ONLY ? RETAILERS.filter((r) => r.key === ONLY) : RETAILERS;
  if (retailers.length === 0) {
    console.error(`No retailer "${ONLY}". Keys: ${RETAILERS.map((r) => r.key).join(", ")}`);
    process.exit(1);
  }

  console.log(WRITE ? "Writing stores.\n" : "Dry run. Nothing is written. Add --write to import.\n");
  if (RUN) console.log(`Using build ${RUN} instead of the latest.\n`);
  console.log("retailer         in file  usable  on file  result");

  const refused: string[] = [];
  let written = 0;

  for (const r of retailers) {
    const pad = r.key.padEnd(16);
    const { count: before, error: countError } = await supabase
      .from("stores")
      .select("id", { count: "exact", head: true })
      .eq("retailer", r.key);
    if (countError) {
      console.error(`\nCould not read the stores table: ${countError.message}`);
      console.error("Is migration 0051 applied?");
      process.exit(1);
    }
    const onFile = before ?? 0;

    let features: unknown[];
    try {
      features = await download(r.spider);
    } catch (e) {
      console.log(`${pad} ${"-".padStart(7)} ${"-".padStart(7)} ${String(onFile).padStart(8)}  REFUSED: ${(e as Error).message}`);
      refused.push(r.key);
      continue;
    }

    const bySource = new Map<string, StoreRow>();
    for (const f of features) {
      const row = storeFromFeature(f, r);
      if (row) bySource.set(row.source_ref, row);
    }
    const rows = [...bySource.values()];
    const cols = `${pad} ${String(features.length).padStart(7)} ${String(rows.length).padStart(7)} ${String(onFile).padStart(8)}`;

    if (rows.length === 0) {
      console.log(`${cols}  REFUSED: no usable stores in the file`);
      refused.push(r.key);
      continue;
    }
    if (!FORCE && onFile > 0 && rows.length < onFile * (1 - MAX_DROP)) {
      const pct = Math.round((1 - rows.length / onFile) * 100);
      console.log(`${cols}  REFUSED: ${pct}% fewer stores than on file (--force to accept)`);
      refused.push(r.key);
      continue;
    }
    if (!WRITE) {
      console.log(`${cols}  would replace`);
      continue;
    }

    const { data, error } = await supabase.rpc("replace_retailer_stores", {
      p_retailer: r.key,
      p_rows: rows,
    });
    if (error) {
      console.log(`${cols}  FAILED: ${error.message} (old rows kept)`);
      refused.push(r.key);
      continue;
    }
    written += Number(data ?? 0);
    console.log(`${cols}  replaced with ${data}`);
  }

  console.log("");
  if (WRITE) console.log(`${written} stores written across ${retailers.length - refused.length} retailers.`);
  if (refused.length > 0) {
    console.log(`NOT updated: ${refused.join(", ")}. Their existing rows, if any, are unchanged.`);
    process.exit(1);
  }
  if (!WRITE) console.log("All retailers look importable. Re-run with --write.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

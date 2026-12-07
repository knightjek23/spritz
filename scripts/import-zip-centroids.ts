// Load a point for every US ZIP code, for Find it nearby (D42). One time.
//   npm run import:zips -- path/to/2024_Gaz_zcta_national.txt            dry run
//   npm run import:zips -- path/to/2024_Gaz_zcta_national.txt --write
//
// The file is the US Census Bureau's ZIP Code Tabulation Area gazetteer,
// public domain. Get it from the Gazetteer Files page under
// "ZIP Code Tabulation Areas":
//   https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html
// Download the zip, unzip it, and pass the path to the .txt inside.
//
// It has a header row and is tab or pipe separated depending on the year
// (the script handles both); the columns used are GEOID (the ZIP),
// INTPTLAT and INTPTLONG. A few ZIP codes are post-office-only and
// are not in this file. Those get the "ZIP code didn't match" message in
// the app, which is the honest answer.
//
// Needs .env.local (Supabase URL + service key) and migration 0051.

import fs from "node:fs";
import { flag, serviceClient } from "./lib-env";

const WRITE = flag("write");
const file = process.argv.slice(2).find((a) => !a.startsWith("--"));
// Fewer than this and the file is the wrong one or cut short.
const MIN_ROWS = 30_000;

async function main() {
  if (!file || !fs.existsSync(file)) {
    console.error("Pass the path to the unzipped gazetteer .txt file. See the note at the top of this script.");
    process.exit(1);
  }

  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/).filter((l) => l.trim());
  // Census has published this file both tab separated (through 2024) and
  // pipe separated (newer years). Take whichever the header row uses.
  const sep = lines[0].includes("|") ? "|" : "\t";
  const header = lines[0].split(sep).map((h) => h.trim().toUpperCase());
  const iZip = header.indexOf("GEOID");
  const iLat = header.indexOf("INTPTLAT");
  const iLng = header.indexOf("INTPTLONG");
  if (iZip < 0 || iLat < 0 || iLng < 0) {
    console.error(`Expected GEOID, INTPTLAT and INTPTLONG columns. Found: ${header.join(", ")}`);
    process.exit(1);
  }

  const rows: Array<{ zip: string; lat: number; lng: number }> = [];
  let skipped = 0;
  for (const line of lines.slice(1)) {
    const cols = line.split(sep).map((c) => c.trim());
    const zip = cols[iZip];
    const lat = Number(cols[iLat]);
    const lng = Number(cols[iLng]);
    if (!/^\d{5}$/.test(zip) || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      skipped++;
      continue;
    }
    rows.push({ zip, lat, lng });
  }

  console.log(`${rows.length} ZIP codes read, ${skipped} lines skipped.`);
  if (rows.length < MIN_ROWS) {
    console.error(`Expected at least ${MIN_ROWS}. This does not look like the full file. Nothing written.`);
    process.exit(1);
  }
  if (!WRITE) {
    console.log("Dry run. Add --write to load them.");
    return;
  }

  const supabase = serviceClient();
  for (let i = 0; i < rows.length; i += 1000) {
    const { error } = await supabase.from("zip_centroids").upsert(rows.slice(i, i + 1000), { onConflict: "zip" });
    if (error) {
      console.error(`Stopped at row ${i}: ${error.message}. Rows before it are loaded; re-running is safe.`);
      process.exit(1);
    }
  }
  const { count } = await supabase.from("zip_centroids").select("zip", { count: "exact", head: true });
  console.log(`Done. zip_centroids now holds ${count} rows.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

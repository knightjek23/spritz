// Pure helpers for the Find it nearby importers (D42). No I/O here, so
// scripts/test-stores.ts can cover the rules that decide what gets written.

import { inUsBounds } from "./geo";
import type { Retailer } from "./retailers";

export interface StoreRow {
  name: string | null;
  address: string;
  city: string;
  state: string | null;
  postal_code: string | null;
  country: string;
  lat: number;
  lng: number;
  phone: string | null;
  source: string;
  source_ref: string;
}

const US_STATES = new Set(
  (
    "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ " +
    "NM NY NC ND OH OK OR PA PR RI SC SD TN TX UT VT VA WA WV WI WY"
  ).split(" "),
);

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** One All The Places GeoJSON feature to one store row, or null when the
 *  feature cannot be used. Field names follow All The Places'
 *  DATA_FORMAT.md.
 *
 *  Dropped: no point, no street address or city, no id, marked closed
 *  (`end_date`), a different brand from the one the retailer entry asks
 *  for, or outside the US (v1 is US only). */
export function storeFromFeature(feature: unknown, retailer: Retailer): StoreRow | null {
  const f = feature as {
    geometry?: { type?: string; coordinates?: unknown } | null;
    properties?: Record<string, unknown> | null;
  } | null;
  const p = f?.properties;
  if (!p) return null;
  if (text(p.end_date)) return null;
  // A collector that publishes several brands in one file: keep only ours.
  if (retailer.brand && text(p.brand).toLowerCase() !== retailer.brand.toLowerCase()) return null;
  // A collector that also lists outlets and in-store restaurants.
  if (retailer.nameIs && text(p.name).toLowerCase() !== retailer.nameIs.toLowerCase()) return null;

  const coords = f?.geometry?.type === "Point" ? f.geometry.coordinates : null;
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const lng = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat === 0 && lng === 0) return null;

  // US only. Trust the country when the source gives one. When it does
  // not, the rough US box alone is not enough (it takes in Toronto), so
  // the state has to be a US one as well.
  const country = text(p["addr:country"]).toUpperCase();
  const state = text(p["addr:state"]).toUpperCase();
  if (country ? country !== "US" : !(US_STATES.has(state) && inUsBounds({ lat, lng }))) return null;

  const address =
    text(p["addr:street_address"]) ||
    [text(p["addr:housenumber"]), text(p["addr:street"])].filter(Boolean).join(" ");
  const city = text(p["addr:city"]);
  const ref = text(p.ref) || (typeof p.ref === "number" ? String(p.ref) : "");
  if (!address || !city || !ref) return null;

  return {
    name: tidyCase(branchName(p, retailer)),
    address: tidyCase(address)!,
    city: tidyCase(city)!,
    state: text(p["addr:state"]) || null,
    postal_code: text(p["addr:postcode"]) || null,
    country: "US",
    lat,
    lng,
    phone: text(p.phone).split(";")[0].trim() || null,
    source: "alltheplaces",
    source_ref: `${retailer.spider}:${ref}`,
  };
}

const KEEP_UPPER = new Set(["NE", "NW", "SE", "SW", "US", "II", "III", "IV"]);

/** Some sources shout ("COSTA MESA", "912 BRANDON TOWN CENTER MALL").
 *  Title-case a value only when it has no lower-case letters at all, so
 *  properly cased text ("McLean", "DeKalb") is never touched. */
export function tidyCase(value: string | null): string | null {
  // Needs a run of four capitals: a short code on its own ("SCP", "NYC")
  // is an abbreviation, not shouting.
  if (!value || /[a-z]/.test(value) || !/[A-Z]{4}/.test(value)) return value;
  return value
    .split(/(\s+|-|\/)/)
    .map((word) =>
      KEEP_UPPER.has(word) || !/[A-Z]/.test(word)
        ? word
        : word.charAt(0) + word.slice(1).toLowerCase(),
    )
    .join("");
}

/** The part of a store's name that tells it apart from the chain's other
 *  stores. `branch` when the source has it; otherwise `name` with the
 *  chain's own name taken off the front. Null when nothing is left. */
function branchName(p: Record<string, unknown>, retailer: Retailer): string | null {
  const branch = text(p.branch);
  if (branch) return branch;
  let name = text(p.name);
  for (const chain of [retailer.name, text(p.brand)]) {
    if (chain && name.toLowerCase().startsWith(chain.toLowerCase())) {
      name = name.slice(chain.length).replace(/^[\s\-–,:|@]+/, "").trim();
    }
  }
  return name || null;
}

/** Minimal CSV reader: quoted fields, doubled quotes, commas and newlines
 *  inside quotes, CRLF, blank lines skipped. Enough for the stockist list,
 *  which is hand-reviewed and three columns wide. */
export function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = input.replace(/^﻿/, "");

  const endRow = () => {
    row.push(field);
    field = "";
    if (row.some((c) => c.trim() !== "")) rows.push(row.map((c) => c.trim()));
    row = [];
  };

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      endRow();
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) endRow();
  return rows;
}

export type Coverage = "most" | "select";

/** The optional fourth CSV column. Blank means "most". Anything else that
 *  is not "most" or "select" is an error the importer reports. */
export function parseCoverage(raw: string | undefined): Coverage | null {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "" || v === "most") return "most";
  if (v === "select") return "select";
  return null;
}

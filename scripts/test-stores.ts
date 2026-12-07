// Unit tests for Find it nearby: `npm run test:stores`.
// Pure functions only. Spec: docs/superpowers/specs/2026-12-06-find-nearby-design.md (D42).

import assert from "node:assert/strict";
import {
  CELL_DEG,
  CELL_SLACK_MILES,
  distanceBucket,
  distanceLabel,
  formatCell,
  haversineMiles,
  inUsBounds,
  isZip,
  parseCell,
  toCell,
} from "../lib/stores/geo";
import { destinationText, directionsUrl, stockLink } from "../lib/stores/links";
import { RETAILERS, retailerByKey, retailerNameKey } from "../lib/stores/retailers";
import { parseCsv, storeFromFeature } from "../lib/stores/import";

let pass = 0;
function ok(name: string) {
  pass++;
  console.log(`  ok  ${name}`);
}

// South Coast Plaza, Costa Mesa, and a point in Santa Ana about 5 km north.
const SCP = { lat: 33.6914, lng: -117.8893 };
const SANTA_ANA = { lat: 33.7455, lng: -117.8677 };

{
  assert.deepEqual(toCell(SCP), { lat: 33.7, lng: -117.88 });
  assert.equal(formatCell(SCP), "33.70,-117.88");
  ok("a position snaps to its 0.02 degree cell");
}

{
  // The cell must hide where in the cell the person is: two positions a few
  // hundred metres apart produce the same string.
  const a = formatCell({ lat: 33.6931, lng: -117.8871 });
  const b = formatCell({ lat: 33.6978, lng: -117.8812 });
  assert.equal(a, b);
  ok("nearby positions share a cell");
}

{
  // Every position is within CELL_SLACK_MILES of its cell centre. Walk the
  // corners of a cell, which are the worst case.
  const centre = { lat: 33.7, lng: -117.88 };
  const half = CELL_DEG / 2 - 1e-9;
  for (const [dLat, dLng] of [[half, half], [half, -half], [-half, half], [-half, -half]]) {
    const p = { lat: centre.lat + dLat, lng: centre.lng + dLng };
    assert.deepEqual(toCell(p), centre);
    assert.ok(haversineMiles(p, centre) < CELL_SLACK_MILES);
  }
  ok("no position is further than the slack from its cell centre");
}

{
  assert.deepEqual(parseCell("33.70,-117.88"), { lat: 33.7, lng: -117.88 });
  // A precise position sent to the route is snapped, never used as sent.
  assert.deepEqual(parseCell("33.691432,-117.889318"), { lat: 33.7, lng: -117.88 });
  for (const bad of ["", "abc", "33.7", "33.7;-117.8", "91,0", "0,181", "33.7,-117.8,5", null, undefined]) {
    assert.equal(parseCell(bad), null);
  }
  ok("parseCell accepts a cell, snaps a precise position, rejects junk");
}

{
  assert.ok(isZip("92626"));
  for (const bad of ["9262", "926267", "9262a", "", " 92626", null, undefined]) {
    assert.equal(isZip(bad), false);
  }
  ok("isZip is exactly five digits");
}

{
  const miles = haversineMiles(SCP, SANTA_ANA);
  assert.ok(miles > 3.7 && miles < 4.1, `got ${miles}`);
  assert.equal(haversineMiles(SCP, SCP), 0);
  // Los Angeles to New York, about 2,450 miles.
  const far = haversineMiles({ lat: 34.05, lng: -118.24 }, { lat: 40.71, lng: -74.01 });
  assert.ok(far > 2400 && far < 2500, `got ${far}`);
  ok("haversine distance in miles");
}

{
  assert.equal(distanceLabel(0.04), "Under 0.1 mi");
  assert.equal(distanceLabel(0.44), "0.4 mi");
  assert.equal(distanceLabel(2.06), "2.1 mi");
  assert.equal(distanceLabel(9.96), "10.0 mi");
  assert.equal(distanceLabel(23.4), "23 mi");
  assert.equal(distanceLabel(Number.NaN), "");
  ok("distance labels");
}

{
  assert.equal(distanceBucket(null), "none");
  assert.equal(distanceBucket(1), "under_5");
  assert.equal(distanceBucket(5), "5_to_15");
  assert.equal(distanceBucket(15), "15_to_50");
  ok("analytics buckets carry no distance");
}

{
  assert.ok(inUsBounds(SCP));
  assert.ok(inUsBounds({ lat: 61.22, lng: -149.9 })); // Anchorage
  assert.ok(inUsBounds({ lat: 21.31, lng: -157.86 })); // Honolulu
  assert.ok(inUsBounds({ lat: 18.47, lng: -66.11 })); // San Juan
  assert.equal(inUsBounds({ lat: 51.51, lng: -0.13 }), false); // London
  assert.equal(inUsBounds({ lat: 35.68, lng: 139.69 }), false); // Tokyo
  assert.equal(inUsBounds({ lat: 19.43, lng: -99.13 }), false); // Mexico City
  ok("rough US bounds");
}

{
  const keys = RETAILERS.map((r) => r.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const r of RETAILERS) {
    assert.match(r.key, /^[a-z0-9_]+$/);
    const url = r.search("Dior Sauvage & Co");
    assert.ok(url.startsWith("https://"), r.key);
    assert.ok(url.includes("Dior%20Sauvage%20%26%20Co"), `${r.key} must encode the query`);
  }
  assert.equal(retailerByKey("sephora")?.name, "Sephora");
  assert.equal(retailerByKey("nope"), null);
  assert.equal(retailerNameKey("Macy's"), retailerNameKey("macys"));
  ok("retailer config: unique keys, encoded https search links");
}

const STORE = {
  retailer: "sephora",
  address: "3333 Bristol St",
  city: "Costa Mesa",
  state: "CA",
  postal_code: "92626",
};

{
  assert.equal(destinationText(STORE), "Sephora, 3333 Bristol St, Costa Mesa, CA 92626");
  assert.equal(
    destinationText({ ...STORE, state: null, postal_code: null }),
    "Sephora, 3333 Bristol St, Costa Mesa",
  );
  assert.ok(directionsUrl(STORE, "ios").startsWith("https://maps.apple.com/?daddr=Sephora%2C%203333"));
  assert.ok(
    directionsUrl(STORE, "other").startsWith(
      "https://www.google.com/maps/dir/?api=1&destination=Sephora%2C%203333",
    ),
  );
  ok("directions links per platform");
}

{
  const base = { fragranceId: "abc-123", house: "Dior", fragranceName: "Sauvage" };
  // No offer at this retailer: the retailer's own search.
  const search = stockLink({ ...base, retailer: "sephora", offerRetailers: ["FragranceNet"] });
  assert.deepEqual(search, {
    url: "https://www.sephora.com/search?keyword=Dior%20Sauvage",
    affiliate: false,
  });
  // An offer at this retailer, spelled the feed's way: the logged redirect.
  const offer = stockLink({ ...base, retailer: "macys", offerRetailers: ["FragranceNet", "Macys"] });
  assert.deepEqual(offer, { url: "/api/buy/abc-123?retailer=Macys", affiliate: true });
  // House already in the name: not repeated.
  const named = stockLink({ ...base, fragranceName: "Dior Homme", retailer: "ulta", offerRetailers: [] });
  assert.equal(named?.url, "https://www.ulta.com/search?search=Dior%20Homme");
  assert.equal(stockLink({ ...base, retailer: "nope", offerRetailers: [] }), null);
  ok("Check stock: offer redirect first, site search otherwise");
}

{
  const feature = {
    type: "Feature",
    geometry: { type: "Point", coordinates: [-117.8893, 33.6914] },
    properties: {
      ref: "0412",
      "@spider": "sephora_us_ca",
      name: "Sephora South Coast Plaza",
      "addr:street_address": "3333 Bristol St",
      "addr:city": "Costa Mesa",
      "addr:state": "CA",
      "addr:postcode": "92626",
      "addr:country": "US",
      phone: "+1 714-241-9800",
    },
  };
  const sephora = retailerByKey("sephora")!;
  assert.deepEqual(storeFromFeature(feature, sephora), {
    name: "South Coast Plaza",
    address: "3333 Bristol St",
    city: "Costa Mesa",
    state: "CA",
    postal_code: "92626",
    country: "US",
    lat: 33.6914,
    lng: -117.8893,
    phone: "+1 714-241-9800",
    source: "alltheplaces",
    source_ref: "sephora_us_ca:0412",
  });

  const p = feature.properties;
  // `branch` wins over a name that repeats the chain.
  assert.equal(
    storeFromFeature({ ...feature, properties: { ...p, branch: "SCP" } }, sephora)?.name,
    "SCP",
  );
  // A name that is only the chain tells two stores apart by nothing: null.
  assert.equal(storeFromFeature({ ...feature, properties: { ...p, name: "Sephora" } }, sephora)?.name, null);
  // Dropped: Canada, closed, no position, no street, no id, Toronto with no country given.
  assert.equal(storeFromFeature({ ...feature, properties: { ...p, "addr:country": "CA" } }, sephora), null);
  assert.equal(storeFromFeature({ ...feature, properties: { ...p, end_date: "yes" } }, sephora), null);
  assert.equal(storeFromFeature({ ...feature, geometry: null }, sephora), null);
  assert.equal(
    storeFromFeature({ ...feature, properties: { ...p, "addr:street_address": undefined } }, sephora),
    null,
  );
  assert.equal(storeFromFeature({ ...feature, properties: { ...p, ref: undefined } }, sephora), null);
  assert.equal(
    storeFromFeature(
      {
        ...feature,
        geometry: { type: "Point", coordinates: [-79.38, 43.65] },
        properties: { ...p, "addr:country": undefined, "addr:state": "ON" },
      },
      sephora,
    ),
    null,
  );
  // No country given, but a US state and a US position: kept.
  assert.equal(
    storeFromFeature({ ...feature, properties: { ...p, "addr:country": undefined } }, sephora)?.city,
    "Costa Mesa",
  );
  ok("All The Places feature to store row, and what gets dropped");
}

{
  const rows = parseCsv('house,retailer,source_url\r\n"Dolce & Gabbana",sephora,https://a.example/x\n\nDior,ulta,"https://b.example/y?a=1,2"\n');
  assert.deepEqual(rows, [
    ["house", "retailer", "source_url"],
    ["Dolce & Gabbana", "sephora", "https://a.example/x"],
    ["Dior", "ulta", "https://b.example/y?a=1,2"],
  ]);
  assert.deepEqual(parseCsv('a,"say ""hi""",c'), [["a", 'say "hi"', "c"]]);
  ok("CSV: quotes, commas in quotes, blank lines, CRLF");
}

console.log(`\n${pass} passed`);

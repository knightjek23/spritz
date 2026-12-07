// Location maths for "Find it nearby" (D42). Pure, no imports, safe on the
// client and the server.
//
// The privacy rule this file exists to hold: the exact position never
// leaves the device. The page rounds it to a cell with toCell() before
// calling the route, and sorts the answer by exact distance locally.

/** Cell size in degrees. 0.02 degrees is about 2.2 km north to south and
 *  about 1.8 km east to west at Los Angeles, an area of roughly 4 km².
 *  California's "precise geolocation" line is a circle of 1,850 ft radius
 *  (about 1 km²), so the cell is deliberately several times coarser. */
export const CELL_DEG = 0.02;

/** How far the true position can sit from the cell centre, in miles, with
 *  margin. The route widens its search by this so nothing near the edge of
 *  50 miles is lost to the rounding. */
export const CELL_SLACK_MILES = 1.5;

export const MAX_MILES = 50;

export interface Point {
  lat: number;
  lng: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Snap a position to the centre of its cell. */
export function toCell(p: Point): Point {
  const steps = 1 / CELL_DEG;
  return {
    lat: round2(Math.round(p.lat * steps) / steps),
    lng: round2(Math.round(p.lng * steps) / steps),
  };
}

export function formatCell(p: Point): string {
  const c = toCell(p);
  return `${c.lat.toFixed(2)},${c.lng.toFixed(2)}`;
}

/** Parse "33.68,-117.92". Anything finer than the cell grid is snapped to
 *  it, so the route never works with a precise position even if a caller
 *  sends one. */
export function parseCell(raw: string | null | undefined): Point | null {
  if (!raw) return null;
  const m = raw.trim().match(/^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return toCell({ lat, lng });
}

export function isZip(raw: string | null | undefined): raw is string {
  return typeof raw === "string" && /^\d{5}$/.test(raw);
}

/** Great-circle distance in miles. Same formula as SQL stores_near. */
export function haversineMiles(a: Point, b: Point): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** "0.4 mi", "2.1 mi", "23 mi". One decimal under ten miles, none above. */
export function distanceLabel(miles: number): string {
  if (!Number.isFinite(miles) || miles < 0) return "";
  if (miles < 0.1) return "Under 0.1 mi";
  if (miles < 10) return `${miles.toFixed(1)} mi`;
  return `${Math.round(miles)} mi`;
}

/** Analytics bucket for the nearest store. Never the distance itself. */
export function distanceBucket(miles: number | null): "under_5" | "5_to_15" | "15_to_50" | "none" {
  if (miles == null) return "none";
  if (miles < 5) return "under_5";
  if (miles < 15) return "5_to_15";
  return "15_to_50";
}

// Rough boxes: the lower 48, Alaska, Hawaii, Puerto Rico. Only used to
// choose between "nothing within 50 miles" and "US only for now", so a
// border town landing on the wrong side costs a slightly wrong sentence.
const US_BOXES: Array<[number, number, number, number]> = [
  // [minLat, maxLat, minLng, maxLng]
  [24.4, 49.5, -125.0, -66.9],
  [51.0, 71.6, -180.0, -129.9],
  [18.8, 22.4, -160.4, -154.7],
  [17.8, 18.6, -67.4, -65.2],
];

export function inUsBounds(p: Point): boolean {
  return US_BOXES.some(
    ([minLat, maxLat, minLng, maxLng]) =>
      p.lat >= minLat && p.lat <= maxLat && p.lng >= minLng && p.lng <= maxLng,
  );
}

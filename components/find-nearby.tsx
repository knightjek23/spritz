"use client";

// "Find it nearby" on the fragrance page (D42).
// Spec: docs/superpowers/specs/2026-12-06-find-nearby-design.md
//
// A collapsed row under the action row. A location or a ZIP code in, the
// closest stores that carry the house out, each with directions and a
// link to check stock at the retailer.
//
// Three rules this component holds:
//   - Nothing is asked for until the person taps. The browser's location
//     prompt never appears on page load.
//   - The exact position stays on this device. Only a cell of about 2 km
//     (formatCell) goes to the route; the list is sorted here by exact
//     distance.
//   - It never says "in stock". These stores carry the house; the
//     retailer's page answers for the bottle.
//
// The row opens in place, like the Buy options, so nothing floats over
// the page. The page only mounts this for a house with stockists on file.

import { useEffect, useId, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import { isNativeApp, nativePlatform } from "@/lib/native";
import {
  MAX_MILES,
  distanceBucket,
  distanceLabel,
  formatCell,
  haversineMiles,
  isZip,
  type Point,
} from "@/lib/stores/geo";
import { directionsUrl, moreShopsUrl, stockLink, telUrl } from "@/lib/stores/links";
import { retailerByKey } from "@/lib/stores/retailers";
import type { NearbyResponse, NearbyStore } from "@/lib/stores/types";

const SAVED_KEY = "spritz_nearby";
const FIRST_ROWS = 3;
const MAX_ROWS = 10;
// Under this, a loading state is a flicker. Show nothing until it passes.
const SKELETON_AFTER_MS = 300;

type Saved = { zip?: string; geo?: boolean };

function readSaved(): Saved {
  try {
    const raw = window.localStorage.getItem(SAVED_KEY);
    const v = raw ? (JSON.parse(raw) as Saved) : {};
    return { zip: isZip(v.zip) ? v.zip : undefined, geo: v.geo === true };
  } catch {
    return {};
  }
}

function writeSaved(v: Saved) {
  try {
    window.localStorage.setItem(SAVED_KEY, JSON.stringify(v));
  } catch {
    /* storage blocked: the next visit just starts from the ask state */
  }
}

function isIos(): boolean {
  if (nativePlatform() === "ios") return true;
  return typeof navigator !== "undefined" && /iPad|iPhone|iPod/.test(navigator.userAgent);
}

const textButton =
  "inline-flex min-h-11 items-center text-sm font-medium text-emerald underline underline-offset-4 hover:no-underline";

export function FindNearby({
  fragranceId,
  fragranceName,
  house,
  houseSlug,
  offerRetailers,
}: {
  fragranceId: string;
  fragranceName: string;
  house: string;
  houseSlug: string;
  /** Retailer names we hold an offer from for this bottle. */
  offerRetailers: string[];
}) {
  const panelId = useId();
  const zipId = useId();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<"ask" | "loading" | "results">("ask");
  const [stores, setStores] = useState<NearbyStore[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [zip, setZip] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [slow, setSlow] = useState(false);
  // What the last finished search used, for "More fragrance shops nearby":
  // a ZIP search names the ZIP, a location search says "near me".
  const [lastSearch, setLastSearch] = useState<{ method: "geo" | "zip"; zip: string | null }>({
    method: "geo",
    zip: null,
  });
  // Read after mount so the server render and the first client render agree.
  const [native, setNative] = useState(false);
  const opened = useRef(false);
  const slowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Guards against an older search landing after a newer one.
  const searchSeq = useRef(0);

  useEffect(() => {
    setNative(isNativeApp());
    return () => {
      if (slowTimer.current) clearTimeout(slowTimer.current);
    };
  }, []);

  function startLoading() {
    setNotice(null);
    setShowAll(false);
    setSlow(false);
    setPhase("loading");
    if (slowTimer.current) clearTimeout(slowTimer.current);
    slowTimer.current = setTimeout(() => setSlow(true), SKELETON_AFTER_MS);
  }

  function backToAsk(message: string | null) {
    if (slowTimer.current) clearTimeout(slowTimer.current);
    setStores([]);
    setNotice(message);
    setPhase("ask");
  }

  /** `exact` is the device position for a location search, null for a ZIP.
   *  It is used only here, to sort; it is never sent. */
  async function runSearch(
    body: { cell: string } | { zip: string },
    exact: Point | null,
    method: "geo" | "zip",
  ) {
    const seq = ++searchSeq.current;
    let res: Response;
    try {
      res = await fetch("/api/stores/near", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ house: houseSlug, ...body }),
      });
    } catch {
      if (seq === searchSeq.current) backToAsk("Couldn't load stores. Try again.");
      return;
    }
    if (seq !== searchSeq.current) return;

    if (res.status === 404) {
      backToAsk("That ZIP code didn't match. Check it and try again.");
      return;
    }
    if (!res.ok) {
      backToAsk("Couldn't load stores. Try again.");
      return;
    }

    let data: NearbyResponse;
    try {
      data = (await res.json()) as NearbyResponse;
    } catch {
      backToAsk("Couldn't load stores. Try again.");
      return;
    }
    if (seq !== searchSeq.current) return;

    if (data.outsideUs) {
      backToAsk("Store search covers the US for now.");
      return;
    }

    const sorted = data.stores
      .map((s) => ({ ...s, miles: exact ? haversineMiles(exact, s) : s.miles }))
      .filter((s) => s.miles <= MAX_MILES)
      // Stores we are confident about first, closest first. "Select"
      // stores (only some carry the house) follow, closest first.
      .sort(
        (a, b) =>
          Number(a.coverage === "select") - Number(b.coverage === "select") || a.miles - b.miles,
      )
      .slice(0, MAX_ROWS);

    if (slowTimer.current) clearTimeout(slowTimer.current);
    setStores(sorted);
    setPhase("results");
    writeSaved(method === "zip" && "zip" in body ? { zip: body.zip } : { geo: true });
    setLastSearch({ method, zip: "zip" in body ? body.zip : null });
    track("nearby_searched", {
      method,
      result_count: sorted.length,
      nearest: distanceBucket(sorted[0]?.miles ?? null),
    });
  }

  function searchByLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      backToAsk("Couldn't get your location. Enter a ZIP code instead.");
      return;
    }
    startLoading();
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const exact = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        void runSearch({ cell: formatCell(exact) }, exact, "geo");
      },
      (err) => {
        writeSaved({});
        backToAsk(
          err.code === err.PERMISSION_DENIED
            ? "Location is off for Spritz. Enter a ZIP code instead."
            : "Couldn't get your location. Enter a ZIP code instead.",
        );
      },
      // City-block accuracy is plenty for "which store is closest", and it
      // is faster and lighter on the battery than a GPS fix.
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 10 * 60_000 },
    );
  }

  function searchByZip(value: string) {
    if (!isZip(value)) {
      setNotice("Enter a 5-digit ZIP code.");
      return;
    }
    startLoading();
    void runSearch({ zip: value }, null, "zip");
  }

  function toggle() {
    const next = !open;
    setOpen(next);
    if (!next) return;
    if (!opened.current) {
      opened.current = true;
      track("nearby_opened", { fragrance_id: fragranceId, house });
    }
    // Pick up where the last visit left off. Both paths are still the
    // person's own tap: nothing runs until the row is opened.
    if (phase === "ask" && !notice) {
      const saved = readSaved();
      if (saved.zip) {
        setZip(saved.zip);
        searchByZip(saved.zip);
      } else if (saved.geo && !isNativeApp()) {
        searchByLocation();
      }
    }
  }

  const visible = showAll ? stores : stores.slice(0, FIRST_ROWS);
  const ios = isIos();
  // Shown under any finished search, including one that found nothing,
  // which is where it helps most.
  const moreShops = (
    <div className="mt-2">
      <a
        href={moreShopsUrl(lastSearch.zip, ios ? "ios" : "other")}
        onClick={() => track("nearby_more_shops_clicked", { method: lastSearch.method })}
        target="_blank"
        rel="noopener noreferrer"
        data-no-longpress
        className={textButton}
      >
        More fragrance shops nearby
      </a>
      <p className="text-xs text-slate">
        Opens your maps app. These shops may not carry {house}.
      </p>
    </div>
  );

  return (
    <section className="mb-6 border-y border-ink/10">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex w-full items-center justify-between gap-4 py-4 text-left"
      >
        <span>
          <span className="block text-sm font-medium text-ink">Find it nearby</span>
          <span className="block text-sm text-slate">Stores near you that carry {house}</span>
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className={`h-4 w-4 shrink-0 text-ink motion-safe:transition-transform ${open ? "rotate-180" : ""}`}
        >
          <path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>

      <div id={panelId} hidden={!open} className="pb-4">
        {phase === "ask" && (
          <div className="space-y-4">
            {!native && (
              <button
                type="button"
                onClick={searchByLocation}
                className="block w-full bg-emerald py-3 text-center font-medium text-cream transition hover:bg-emerald/90"
              >
                Use my location
              </button>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                searchByZip(zip.trim());
              }}
              className="flex items-end gap-2"
            >
              <div className="min-w-0 flex-1">
                <label htmlFor={zipId} className="mb-2 block text-sm text-ink">
                  ZIP code
                </label>
                <input
                  id={zipId}
                  type="text"
                  inputMode="numeric"
                  autoComplete="postal-code"
                  pattern="[0-9]{5}"
                  maxLength={5}
                  value={zip}
                  onChange={(e) => setZip(e.target.value.replace(/\D/g, ""))}
                  className="min-h-12 w-full border border-ink/25 bg-cream px-4 text-base text-ink placeholder:text-slate focus:border-emerald focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="min-h-12 border border-ink/25 px-4 text-sm font-medium text-ink transition hover:bg-paper"
              >
                Search
              </button>
            </form>
            {notice && (
              <p role="status" className="text-sm text-ink">
                {notice}
              </p>
            )}
            <p className="text-xs text-slate">
              Your location is used for this search only. We don&apos;t save it.
            </p>
          </div>
        )}

        {phase === "loading" && (
          <div role="status" aria-label="Finding stores" className="min-h-[72px] space-y-2">
            {slow &&
              [0, 1, 2].map((i) => (
                <div key={i} className="h-[72px] bg-ink/5 motion-safe:animate-pulse" />
              ))}
          </div>
        )}

        {phase === "results" && (
          <div>
            <div className="mb-2 flex items-center justify-between gap-4">
              <p className="font-mono text-xs uppercase tracking-widest text-slate">
                Stores that carry {house}
              </p>
              <button type="button" onClick={() => backToAsk(null)} className={`${textButton} shrink-0`}>
                Change location
              </button>
            </div>

            {stores.length === 0 ? (
              <>
                <p role="status" className="text-sm text-ink">
                  No stores within {MAX_MILES} miles carry {house}. You can still buy it online.
                </p>
                {moreShops}
              </>
            ) : (
              <>
                <ul className="divide-y divide-ink/10">
                  {visible.map((s) => {
                    const retailer = retailerByKey(s.retailer);
                    const select = s.coverage === "select";
                    const tel = select ? telUrl(s.phone) : null;
                    const stock = stockLink({
                      retailer: s.retailer,
                      fragranceId,
                      house,
                      fragranceName,
                      offerRetailers,
                    });
                    return (
                      <li key={s.id} className="py-2">
                        <div className="flex items-baseline justify-between gap-4">
                          <p className="text-sm font-medium text-ink">
                            {retailer?.name ?? s.retailer}
                            {s.name ? `, ${s.name}` : ""}
                          </p>
                          <p className="shrink-0 text-sm tabular-nums text-slate">
                            {distanceLabel(s.miles)}
                          </p>
                        </div>
                        <p className="text-sm text-slate">
                          {s.address}, {s.city}
                        </p>
                        {select && <p className="text-sm text-slate">Select stores. Call ahead.</p>}
                        <div className="flex gap-6">
                          <a
                            href={directionsUrl(s, ios ? "ios" : "other")}
                            onClick={() =>
                              track("nearby_directions_clicked", { retailer: s.retailer })
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            data-no-longpress
                            className={textButton}
                          >
                            Directions
                          </a>
                          {stock && (
                            <a
                              href={stock.url}
                              onClick={() =>
                                track("nearby_stock_clicked", {
                                  retailer: s.retailer,
                                  affiliate: stock.affiliate,
                                })
                              }
                              target="_blank"
                              rel={
                                stock.affiliate
                                  ? "noopener noreferrer sponsored"
                                  : "noopener noreferrer"
                              }
                              data-no-longpress
                              className={textButton}
                            >
                              Check stock
                            </a>
                          )}
                          {tel && (
                            <a
                              href={tel}
                              onClick={() => track("nearby_call_clicked", { retailer: s.retailer })}
                              data-no-longpress
                              className={textButton}
                            >
                              Call
                            </a>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {!showAll && stores.length > FIRST_ROWS && (
                  <button type="button" onClick={() => setShowAll(true)} className={textButton}>
                    Show more
                  </button>
                )}
                <p className="mt-2 text-xs text-slate">
                  These stores carry {house}. Not every store has every bottle, so check stock
                  before you go.
                </p>
                {moreShops}
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

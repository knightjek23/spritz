"use client";

// /find: the results of a Find a fragrance search (D45).
//
// The server renders the first page from the URL and hands it over; from
// then on this component owns the filters. Removing a chip or applying the
// panel rewrites the URL in place (so a refresh, a shared link and Back all
// land on the same list) and loads the new first page.
//
// Layout, top to bottom: the active filters as removable chips, "Edit
// filters" (opens the same panel Home and Library use), the count line,
// bottles that fit everything, then, when three or more notes were picked,
// "Close matches": bottles missing exactly one note, each showing which.
// "See more" appends 50 at a time, like the note and family pages.

import { useRef, useState } from "react";
import Link from "next/link";
import { BottleImage } from "@/components/bottle-image";
import { SpritzLoader } from "@/components/spritz-loader";
import { FindFragrancePanel, findEventProps } from "@/components/find-fragrance";
import { track } from "@/lib/analytics";
import { familyName } from "@/lib/families";
import {
  EMPTY_FILTERS,
  GENDERS,
  filterCount,
  filtersToParams,
  findHref,
  numberWord,
  type FindFilters,
  type FindPick,
  type FindResponse,
  type FindRow,
} from "@/lib/find-shared";

const EYEBROW = "font-mono text-xs uppercase tracking-widest text-slate";
const TEXT_LINK = "text-sm text-emerald underline underline-offset-4 hover:text-emerald/80 transition";
const SECONDARY =
  "inline-flex min-h-[44px] items-center justify-center gap-2 border border-ink/15 px-4 text-sm font-medium text-ink transition hover:bg-ink/5 disabled:opacity-60";

interface Chip {
  key: string;
  label: string;
  without: FindFilters;
}

/** One removable chip per active filter, in the order the panel lists them. */
function chipsFor(f: FindFilters): Chip[] {
  return [
    ...f.genders.map((g) => ({
      key: `g:${g}`,
      label: GENDERS.find((x) => x.value === g)?.label ?? g,
      without: { ...f, genders: f.genders.filter((x) => x !== g) },
    })),
    ...f.houses.map((h) => ({ key: `h:${h.slug}`, label: h.label, without: { ...f, houses: f.houses.filter((x) => x.slug !== h.slug) } })),
    ...f.families.map((fam) => ({ key: `f:${fam}`, label: familyName(fam), without: { ...f, families: f.families.filter((x) => x !== fam) } })),
    ...f.notes.map((n) => ({ key: `n:${n.slug}`, label: n.label, without: { ...f, notes: f.notes.filter((x) => x.slug !== n.slug) } })),
  ];
}

function countLine(exact: number, notes: FindPick[]): string {
  const bottles = `${exact.toLocaleString()} fragrance${exact === 1 ? "" : "s"}`;
  if (notes.length === 0) return bottles;
  if (notes.length === 1) return `${bottles} with ${notes[0].label}`;
  return `${bottles} with ${notes.length === 2 ? "both" : `all ${notes.length}`} notes`;
}

function ResultRow({ row, notes, position }: { row: FindRow; notes: FindPick[]; position: number }) {
  return (
    <li>
      <Link
        href={`/fragrance/${row.id}`}
        onClick={() => track("find_result_opened", { fragrance_id: row.id, position, close_match: row.close })}
        className="flex items-center gap-3 px-3 py-2 bg-paper border border-ink/10 hover:brightness-95 transition"
      >
        <div className="shrink-0 w-12 h-16 relative">
          <BottleImage
            src={row.bottle_image_url}
            house={row.house}
            name={row.name}
            sizes="48px"
            className="object-contain mix-blend-multiply"
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-medium truncate">{row.name}</div>
          <div className="text-xs text-slate truncate">
            {row.house}
            {row.year ? ` · ${row.year}` : ""}
          </div>
          {row.close && (
            // Which of the picked notes this bottle carries, and the one it lacks.
            <div className="mt-1 flex flex-wrap gap-1">
              {notes.map((n, i) => {
                const has = row.matched.includes(i);
                return (
                  <span
                    key={n.slug}
                    className={`font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 border ${
                      has ? "border-emerald/40 text-emerald" : "border-ink/10 text-slate/60 line-through"
                    }`}
                  >
                    <span className="sr-only">{has ? "Has " : "Missing "}</span>
                    {n.label}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </Link>
    </li>
  );
}

export function FindResults({
  initialFilters,
  initialPage,
  popularNotes,
}: {
  initialFilters: FindFilters;
  /** First page for initialFilters, or null when it could not be loaded (or no filters). */
  initialPage: FindResponse | null;
  popularNotes: FindPick[];
}) {
  const [filters, setFilters] = useState(initialFilters);
  const [page, setPage] = useState<FindResponse | null>(initialPage);
  const [state, setState] = useState<"idle" | "loading" | "error">(
    initialPage === null && filterCount(initialFilters) > 0 ? "error" : "idle",
  );
  const [moreState, setMoreState] = useState<"idle" | "loading" | "error">("idle");
  // The panel starts open when there is nothing to show yet.
  const [editing, setEditing] = useState(filterCount(initialFilters) === 0);
  const [draft, setDraft] = useState(initialFilters);
  // Guards against an older, slower response landing over a newer one.
  const requestId = useRef(0);

  const active = filterCount(filters) > 0;
  const chips = chipsFor(filters);

  async function load(next: FindFilters) {
    const id = ++requestId.current;
    if (filterCount(next) === 0) {
      setPage(null);
      setState("idle");
      return;
    }
    setState("loading");
    try {
      const res = await fetch(`/api/find?${filtersToParams(next).toString()}`);
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as FindResponse;
      if (id !== requestId.current) return;
      setPage(body);
      setState("idle");
      track("find_searched", { ...findEventProps(next, body.exact), surface: "find" });
    } catch {
      if (id !== requestId.current) return;
      setState("error");
    }
  }

  function apply(next: FindFilters) {
    setFilters(next);
    setDraft(next);
    setMoreState("idle");
    // Same history entry: editing filters should not stack Back steps.
    window.history.replaceState(null, "", findHref(next));
    if (filterCount(next) === 0) setEditing(true);
    void load(next);
  }

  async function loadMore() {
    if (!page || moreState === "loading") return;
    const id = requestId.current;
    setMoreState("loading");
    try {
      const params = filtersToParams(filters);
      params.set("offset", String(page.rows.length));
      const res = await fetch(`/api/find?${params.toString()}`);
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as FindResponse;
      if (id !== requestId.current) return;
      setPage((prev) => {
        if (!prev) return prev;
        // Belt and braces against a double tap landing twice.
        const seen = new Set(prev.rows.map((r) => r.id));
        return { ...prev, rows: [...prev.rows, ...body.rows.filter((r) => !seen.has(r.id))] };
      });
      setMoreState("idle");
    } catch {
      if (id === requestId.current) setMoreState("error");
    }
  }

  const exactRows = page ? page.rows.filter((r) => !r.close) : [];
  const closeRows = page ? page.rows.filter((r) => r.close) : [];
  const total = page ? page.exact + page.close : 0;
  const remaining = page ? Math.max(0, total - page.rows.length) : 0;
  const nothing = active && state === "idle" && page !== null && total === 0;
  const word = numberWord(chips.length);

  return (
    <>
      <header className="mb-4">
        <p className={`${EYEBROW} mb-2`}>The library</p>
        <h1 className="font-display text-3xl">Find a fragrance</h1>
      </header>

      {active && (
        <div className="mb-6">
          <ul className="flex flex-wrap gap-2 mb-3" aria-label="Active filters">
            {chips.map((c) => (
              <li key={c.key} className="inline-flex h-7 items-center bg-paper border border-ink/10 text-ink text-sm pl-3">
                {c.label}
                <button
                  type="button"
                  aria-label={`Remove ${c.label}`}
                  onClick={() => apply(c.without)}
                  className="h-7 w-7 inline-flex items-center justify-center text-slate hover:text-ink transition"
                >
                  <svg viewBox="0 0 16 16" fill="none" className="w-3.5 h-3.5" aria-hidden>
                    <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-4">
            <button
              type="button"
              aria-expanded={editing}
              onClick={() => {
                setDraft(filters);
                setEditing((v) => !v);
              }}
              className={SECONDARY}
            >
              {editing ? "Close filters" : "Edit filters"}
            </button>
            <button type="button" onClick={() => apply(EMPTY_FILTERS)} className={TEXT_LINK}>
              Clear all
            </button>
          </div>
        </div>
      )}

      {editing && (
        <div className={active ? "mb-8 pb-8 border-b border-ink/10" : "mb-8"}>
          {!active && (
            <p className="text-sm text-slate mb-6">Filter the catalog by gender, house, family and notes.</p>
          )}
          <FindFragrancePanel
            value={draft}
            onChange={setDraft}
            popularNotes={popularNotes}
            showHeading={false}
            onSubmit={(f) => {
              setEditing(false);
              apply(f);
            }}
          />
        </div>
      )}

      {state === "loading" && (
        <div role="status" aria-live="polite" className="flex items-center gap-3 mb-4">
          <SpritzLoader size={36} label="" />
          <p className="text-slate text-sm">Finding fragrances</p>
        </div>
      )}

      {state === "error" && (
        <div className="border border-dashed border-ink/15 p-6 mb-6">
          <p className="text-sm text-slate leading-relaxed mb-3">
            The list didn&apos;t load. Your filters are still set.
          </p>
          <button type="button" onClick={() => void load(filters)} className={SECONDARY}>
            Try again
          </button>
        </div>
      )}

      {nothing && (
        <div className="border border-dashed border-ink/15 p-6">
          <p className="font-display text-xl mb-2">
            {chips.length === 1 ? "Nothing matches that." : `Nothing matches all ${word ?? "of those"}.`}
          </p>
          <p className="text-sm text-slate leading-relaxed">
            {chips.length === 1 ? "Clear it and try another filter." : "Remove a filter above to widen the search."}
            {page?.suggestion
              ? ` Dropping ${page.suggestion.label} gives ${page.suggestion.count.toLocaleString()} fragrance${
                  page.suggestion.count === 1 ? "" : "s"
                }.`
              : ""}
          </p>
        </div>
      )}

      {active && state === "idle" && page !== null && total > 0 && (
        <>
          {exactRows.length > 0 ? (
            <section className="mb-8">
              <p className={`${EYEBROW} mb-3`}>{countLine(page.exact, filters.notes)}</p>
              <ul className="space-y-2">
                {exactRows.map((r, i) => (
                  <ResultRow key={r.id} row={r} notes={filters.notes} position={i + 1} />
                ))}
              </ul>
            </section>
          ) : (
            page.exact === 0 && (
              <p className="text-sm text-slate leading-relaxed mb-6">
                No bottle carries all {filters.notes.length} notes. These come closest.
              </p>
            )
          )}

          {closeRows.length > 0 && (
            <section className="mb-4">
              <p className={EYEBROW}>Close matches</p>
              <p className="text-sm text-slate mt-1 mb-3">
                {page.close.toLocaleString()} {page.exact > 0 ? "more " : ""}
                {page.close === 1 ? "carries" : "carry"} {filters.notes.length - 1} of your {filters.notes.length} notes.
              </p>
              <ul className="space-y-2">
                {closeRows.map((r, i) => (
                  <ResultRow key={r.id} row={r} notes={filters.notes} position={exactRows.length + i + 1} />
                ))}
              </ul>
            </section>
          )}

          {remaining > 0 && (
            <div className="mt-4 flex flex-col items-center gap-2">
              <button type="button" onClick={() => void loadMore()} disabled={moreState === "loading"} className={`${SECONDARY} px-5`}>
                {moreState === "loading" ? (
                  <>
                    <SpritzLoader size={20} label="" />
                    Loading
                  </>
                ) : moreState === "error" ? (
                  "Couldn't load more. Try again"
                ) : (
                  "See more"
                )}
              </button>
              <p className="font-mono text-[11px] uppercase tracking-widest text-slate" aria-live="polite">
                Showing {page.rows.length.toLocaleString()} of {total.toLocaleString()}
              </p>
            </div>
          )}
        </>
      )}
    </>
  );
}

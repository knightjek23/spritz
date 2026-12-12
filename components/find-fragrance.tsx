"use client";

// Find a fragrance (D45): the filter section on Home and Library, and the
// same panel behind "Edit filters" on /find.
//
//   FindFragrancePanel   the four filter groups and the button. Controlled:
//                        the caller owns the filters.
//   FindFragranceEntry   the section as it sits on Home and Library. Owns
//                        its filters and opens /find when the button is
//                        pressed.
//
// How a search is put together (spec 2026-12-11, sections 2 and 3):
//   Gender   one or more, exact (Masculine alone leaves out Unisex).
//   House    one or more from a typeahead; any picked house counts.
//   Family   one or more pills; a bottle must sit in every picked family.
//   Notes    typed (commas add several at once) or picked from the pills;
//            every note is required, close matches follow on /find.
//
// Family and note pills carry their catalogued colour (lib/swatches.ts).
// A picked pill keeps its colour a shade darker with an ink outline. Gender
// has no catalogued colour, so its picked state is the emerald fill the
// Men / Women toggles use.
//
// The button shows how many bottles fit before it is pressed, so the tap is
// never a guess. The count is fetched a beat after the last change.

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { track } from "@/lib/analytics";
import { familyName } from "@/lib/families";
import { familySwatch, noteSwatch } from "@/lib/swatches";
import {
  EMPTY_FILTERS,
  FAMILIES_SHOWN,
  FIND_FAMILIES,
  GENDERS,
  MAX_FIND_HOUSES,
  MAX_FIND_NOTES,
  NOTES_SHOWN,
  darken,
  filterCount,
  filtersToParams,
  findHref,
  type FindCounts,
  type FindFilters,
  type FindPick,
  type FindSuggestHit,
  type Gender,
} from "@/lib/find-shared";

const LABEL = "font-mono text-[10px] uppercase tracking-widest text-slate mb-2";
const TEXT_LINK = "text-sm text-emerald underline underline-offset-4 hover:text-emerald/80 transition";

/** Event props for find_searched: counts and slugs, nothing typed by hand. */
export function findEventProps(f: FindFilters, results?: number) {
  return {
    genders: f.genders,
    houses: f.houses.map((h) => h.slug),
    families: f.families,
    notes: f.notes.map((n) => n.slug),
    ...(results === undefined ? {} : { results }),
  };
}

// ---------------------------------------------------------------------
// Pills
// ---------------------------------------------------------------------

/** A family or note pill in its catalogued colour. */
function ColourPill({
  label,
  colour,
  selected,
  onToggle,
}: {
  label: string;
  colour: string;
  selected: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      style={{ backgroundColor: selected ? darken(colour) : colour }}
      className={
        "inline-flex h-8 items-center px-3 text-sm text-ink border transition hover:brightness-95 " +
        (selected ? "border-ink" : "border-ink/10")
      }
    >
      {label}
    </button>
  );
}

// ---------------------------------------------------------------------
// Token field: picked items as removable tokens, with a typeahead
// ---------------------------------------------------------------------

function RemoveIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" className="w-3.5 h-3.5" aria-hidden>
      <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" className="w-4 h-4 text-slate shrink-0" aria-hidden>
      <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.3" />
      <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

async function fetchSuggest(kind: "house" | "note", q: string, signal?: AbortSignal): Promise<FindSuggestHit[]> {
  const res = await fetch(`/api/find/suggest?kind=${kind}&q=${encodeURIComponent(q)}`, { signal });
  if (!res.ok) throw new Error(String(res.status));
  const body = (await res.json()) as { hits?: FindSuggestHit[] };
  return body.hits ?? [];
}

function TokenField({
  kind,
  labelId,
  tokens,
  max,
  placeholder,
  onChange,
}: {
  kind: "house" | "note";
  labelId: string;
  tokens: FindPick[];
  max: number;
  placeholder: string;
  onChange: (next: FindPick[]) => void;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<FindSuggestHit[]>([]);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  // What to say under the field: a word that matched nothing, or the cap.
  const [message, setMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const noun = kind === "house" ? "house" : "note";
  const full = tokens.length >= max;

  // Latest tokens for the async paths below, which outlive a render.
  const tokensRef = useRef(tokens);
  tokensRef.current = tokens;

  const picked = useMemo(() => new Set(tokens.map((t) => t.slug)), [tokens]);
  const shown = useMemo(() => hits.filter((h) => !picked.has(h.slug)), [hits, picked]);

  // Suggestions for what is being typed (the last comma-separated piece).
  useEffect(() => {
    const piece = q.split(/[,;]/).pop()?.trim() ?? "";
    if (piece.length < 2) {
      setHits([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      fetchSuggest(kind, piece, ctrl.signal)
        .then((h) => {
          setHits(h);
          setHighlight(0);
        })
        .catch(() => {
          // Aborted or offline: keep whatever was showing.
        });
    }, 150);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q, kind]);

  // Close the list on a tap elsewhere.
  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  function add(picks: FindPick[]): FindPick[] {
    const next = [...tokensRef.current];
    for (const p of picks) {
      if (next.length >= max) break;
      if (!next.some((t) => t.slug === p.slug)) next.push({ slug: p.slug, label: p.label });
    }
    if (next.length !== tokensRef.current.length) onChange(next);
    return next;
  }

  function pick(hit: FindSuggestHit) {
    add([hit]);
    setQ("");
    setHits([]);
    setOpen(false);
    setMessage(null);
    inputRef.current?.focus();
  }

  /**
   * Turn typed or pasted text into tokens: "frankincense, myrrh, patchouli"
   * adds three. Each piece takes its best match; a piece that matches
   * nothing stays in the field so it can be fixed.
   */
  async function commit(text: string) {
    const pieces = text
      .split(/[,;]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (pieces.length === 0) return;
    const found: FindPick[] = [];
    const missed: string[] = [];
    await Promise.all(
      pieces.map(async (piece, i) => {
        try {
          const h = piece.length >= 2 ? await fetchSuggest(kind, piece) : [];
          if (h[0]) found[i] = h[0];
          else missed.push(piece);
        } catch {
          missed.push(piece);
        }
      }),
    );
    const before = tokensRef.current.length;
    const wanted = found.filter(Boolean);
    const after = add(wanted).length;
    setQ(missed.join(", "));
    setHits([]);
    setOpen(false);
    if (missed.length > 0) {
      setMessage(missed.length === 1 ? `No ${noun} called "${missed[0]}".` : `No ${noun}s called ${missed.map((m) => `"${m}"`).join(", ")}.`);
    } else if (after - before < new Set(wanted.map((w) => w.slug)).size && after >= max) {
      setMessage(`Up to ${max} ${noun}s at a time.`);
    } else {
      setMessage(null);
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" && shown.length > 0) {
      e.preventDefault();
      setOpen(true);
      setHighlight((h) => (h + 1) % shown.length);
    } else if (e.key === "ArrowUp" && shown.length > 0) {
      e.preventDefault();
      setHighlight((h) => (h - 1 + shown.length) % shown.length);
    } else if (e.key === "Enter") {
      if (!q.trim()) return;
      e.preventDefault();
      const single = !/[,;]/.test(q);
      if (single && open && shown[highlight]) pick(shown[highlight]);
      else void commit(q);
    } else if (e.key === "," || e.key === ";") {
      e.preventDefault();
      if (q.trim()) void commit(q);
    } else if (e.key === "Backspace" && q === "" && tokens.length > 0) {
      onChange(tokens.slice(0, -1));
      setMessage(null);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  function onPaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData("text");
    if (/[,;\n]/.test(text)) {
      e.preventDefault();
      void commit(`${q} ${text}`.replace(/\n/g, ","));
    }
  }

  const listOpen = open && shown.length > 0 && !full;

  return (
    <div ref={boxRef} className="relative">
      {/* The whole box focuses the input, so the field reads as one target. */}
      <div
        onClick={() => inputRef.current?.focus()}
        className="flex flex-wrap items-center gap-2 border border-ink/20 bg-cream px-3 py-2 min-h-[48px] cursor-text focus-within:border-ink transition-colors"
      >
        {tokens.length === 0 && <SearchIcon />}
        {tokens.map((t) => (
          <span key={t.slug} className="inline-flex h-7 items-center bg-emerald text-cream text-sm pl-3">
            {t.label}
            <button
              type="button"
              aria-label={`Remove ${t.label}`}
              onClick={(e) => {
                e.stopPropagation();
                onChange(tokens.filter((x) => x.slug !== t.slug));
                setMessage(null);
              }}
              className="h-7 w-7 inline-flex items-center justify-center opacity-80 hover:opacity-100 transition"
            >
              <RemoveIcon />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-labelledby={labelId}
          aria-expanded={listOpen}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={listOpen ? `${listId}-${highlight}` : undefined}
          value={q}
          disabled={full && q === ""}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setMessage(null);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          placeholder={full ? `Up to ${max}` : tokens.length > 0 ? "Add another" : placeholder}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="done"
          // 16px so iOS does not zoom the page on focus.
          className="flex-1 min-w-[8ch] bg-transparent text-base text-ink placeholder:text-slate focus:outline-none disabled:cursor-not-allowed"
        />
      </div>

      {listOpen && (
        <ul
          id={listId}
          role="listbox"
          aria-labelledby={labelId}
          className="absolute left-0 right-0 top-full mt-2 bg-cream border border-ink/10 shadow-lg z-20"
        >
          {shown.map((h, i) => (
            <li
              key={h.slug}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === highlight}
              onMouseEnter={() => setHighlight(i)}
              // mousedown, not click: the input must not blur first.
              onMouseDown={(e) => {
                e.preventDefault();
                pick(h);
              }}
              className={`flex items-center gap-3 px-3 py-2 cursor-pointer ${i === highlight ? "bg-paper" : ""}`}
            >
              {kind === "note" ? (
                <span
                  className="w-9 h-9 shrink-0 border border-ink/10"
                  style={{ backgroundColor: noteSwatch(h.label).bg }}
                  aria-hidden
                />
              ) : (
                <span className="w-9 h-9 shrink-0 flex items-center justify-center border border-ink/15 font-serif text-lg text-ink" aria-hidden>
                  {h.label.trim().charAt(0).toUpperCase()}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block font-medium truncate">{h.label}</span>
                <span className="block text-xs text-slate">
                  {h.count.toLocaleString()} fragrance{h.count === 1 ? "" : "s"}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {message && (
        <p role="status" className="text-xs text-burgundy mt-2">
          {message}
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
// The panel
// ---------------------------------------------------------------------

function buttonState(filters: FindFilters, counts: FindCounts | null, failed: boolean): { label: string; disabled: boolean } {
  if (filterCount(filters) === 0) return { label: "Find fragrances", disabled: false };
  // The count is a courtesy: if it can't load, the button still works.
  if (failed || counts === null) return { label: "Show fragrances", disabled: false };
  if (counts.exact > 0) {
    return { label: `Show ${counts.exact.toLocaleString()} fragrance${counts.exact === 1 ? "" : "s"}`, disabled: false };
  }
  if (counts.close > 0) {
    return { label: `Show ${counts.close.toLocaleString()} close match${counts.close === 1 ? "" : "es"}`, disabled: false };
  }
  return { label: "No matches. Remove a filter", disabled: true };
}

export function FindFragrancePanel({
  value,
  onChange,
  onSubmit,
  popularNotes,
  showHeading = true,
}: {
  value: FindFilters;
  onChange: (next: FindFilters) => void;
  /** Button pressed. Not called while nothing matches. */
  onSubmit: (filters: FindFilters, counts: FindCounts | null) => void;
  /** Most common notes, most common first: 8 show, the rest sit behind "More notes". */
  popularNotes: FindPick[];
  /** Off on /find, where the page already carries the heading. */
  showHeading?: boolean;
}) {
  const ids = useId();
  const [moreFamilies, setMoreFamilies] = useState(false);
  const [moreNotes, setMoreNotes] = useState(false);
  const [counts, setCounts] = useState<FindCounts | null>(null);
  const [countFailed, setCountFailed] = useState(false);

  const query = filtersToParams(value).toString();
  const active = filterCount(value) > 0;

  // Live count for the button, a beat after the last change.
  useEffect(() => {
    setCounts(null);
    setCountFailed(false);
    if (!query) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/find?count=1&${query}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? (r.json() as Promise<FindCounts>) : Promise.reject(new Error(String(r.status)))))
        .then(setCounts)
        .catch((e: unknown) => {
          if ((e as { name?: string })?.name !== "AbortError") setCountFailed(true);
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query]);

  const toggleGender = (g: Gender) =>
    onChange({ ...value, genders: value.genders.includes(g) ? value.genders.filter((x) => x !== g) : [...value.genders, g] });
  const toggleFamily = (f: string) =>
    onChange({ ...value, families: value.families.includes(f) ? value.families.filter((x) => x !== f) : [...value.families, f] });
  const noteLimit = value.notes.length >= MAX_FIND_NOTES;
  const toggleNote = (n: FindPick) => {
    const on = value.notes.some((x) => x.slug === n.slug);
    if (!on && noteLimit) return;
    onChange({ ...value, notes: on ? value.notes.filter((x) => x.slug !== n.slug) : [...value.notes, n] });
  };

  // A picked family always shows, even when the list is closed.
  const families = moreFamilies
    ? FIND_FAMILIES
    : FIND_FAMILIES.filter((f, i) => i < FAMILIES_SHOWN || value.families.includes(f));
  const hiddenFamilies = FIND_FAMILIES.length - families.length;
  const notePills = moreNotes ? popularNotes : popularNotes.slice(0, NOTES_SHOWN);
  const button = buttonState(value, counts, countFailed);

  return (
    <div>
      {showHeading && (
        <>
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="font-display text-2xl">Find a fragrance</h2>
            {active && (
              <button type="button" onClick={() => onChange(EMPTY_FILTERS)} className={`${TEXT_LINK} shrink-0`}>
                Clear all
              </button>
            )}
          </div>
          <p className="text-sm text-slate mt-1 mb-6">Filter the catalog by gender, house, family and notes.</p>
        </>
      )}

      <div className="space-y-4">
        <div role="group" aria-labelledby={`${ids}-gender`}>
          <p id={`${ids}-gender`} className={LABEL}>
            Gender
          </p>
          <div className="grid grid-cols-3 gap-2">
            {GENDERS.map((g) => {
              const on = value.genders.includes(g.value);
              return (
                <button
                  key={g.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleGender(g.value)}
                  className={
                    "h-8 text-sm text-center border transition " +
                    (on ? "bg-emerald border-emerald text-cream" : "bg-paper border-ink/10 text-ink hover:brightness-95")
                  }
                >
                  {g.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p id={`${ids}-house`} className={LABEL}>
            House
          </p>
          <TokenField
            kind="house"
            labelId={`${ids}-house`}
            tokens={value.houses}
            max={MAX_FIND_HOUSES}
            placeholder="Search houses"
            onChange={(houses) => onChange({ ...value, houses })}
          />
        </div>

        <div role="group" aria-labelledby={`${ids}-family`}>
          <p id={`${ids}-family`} className={LABEL}>
            Family
          </p>
          <div className="flex flex-wrap gap-2">
            {families.map((f) => (
              <ColourPill
                key={f}
                label={familyName(f)}
                colour={familySwatch(f).bg}
                selected={value.families.includes(f)}
                onToggle={() => toggleFamily(f)}
              />
            ))}
          </div>
          <button
            type="button"
            aria-expanded={moreFamilies}
            onClick={() => setMoreFamilies((v) => !v)}
            className={`${TEXT_LINK} mt-2 px-1 py-1`}
          >
            {moreFamilies ? "Fewer families" : `${hiddenFamilies} more`}
          </button>
        </div>

        <div role="group" aria-labelledby={`${ids}-notes`}>
          <p id={`${ids}-notes`} className={LABEL}>
            Notes
          </p>
          <TokenField
            kind="note"
            labelId={`${ids}-notes`}
            tokens={value.notes}
            max={MAX_FIND_NOTES}
            placeholder="Add a note, like frankincense"
            onChange={(notes) => onChange({ ...value, notes })}
          />
          {notePills.length > 0 && (
            <>
              <div className="flex flex-wrap gap-2 mt-2">
                {notePills.map((n) => (
                  <ColourPill
                    key={n.slug}
                    label={n.label}
                    colour={noteSwatch(n.label).bg}
                    selected={value.notes.some((x) => x.slug === n.slug)}
                    onToggle={() => toggleNote(n)}
                  />
                ))}
              </div>
              {popularNotes.length > NOTES_SHOWN && (
                <button
                  type="button"
                  aria-expanded={moreNotes}
                  onClick={() => setMoreNotes((v) => !v)}
                  className={`${TEXT_LINK} mt-2 px-1 py-1`}
                >
                  {moreNotes ? "Fewer notes" : "More notes"}
                </button>
              )}
            </>
          )}
          <p className="text-xs text-slate mt-2">
            {noteLimit
              ? `That's the limit of ${MAX_FIND_NOTES} notes. Remove one to add another.`
              : "Add as many as you like. Commas work too: frankincense, myrrh, patchouli."}
          </p>
        </div>
      </div>

      <button
        type="button"
        aria-disabled={button.disabled}
        onClick={() => {
          if (!button.disabled) onSubmit(value, counts);
        }}
        className={
          "mt-6 w-full py-4 font-medium tracking-wide transition " +
          (button.disabled ? "bg-ink/10 text-slate cursor-not-allowed" : "bg-emerald text-cream hover:bg-emerald/90")
        }
      >
        {/* Announce the count as it changes without stealing focus. */}
        <span aria-live="polite">{button.label}</span>
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------
// The section on Home and Library
// ---------------------------------------------------------------------

export function FindFragranceEntry({
  popularNotes,
  surface,
}: {
  popularNotes: FindPick[];
  /** Where the section sits, for analytics. */
  surface: "home" | "library";
}) {
  const router = useRouter();
  const [filters, setFilters] = useState<FindFilters>(EMPTY_FILTERS);

  return (
    <section className="mb-6" aria-label="Find a fragrance">
      <FindFragrancePanel
        value={filters}
        onChange={setFilters}
        popularNotes={popularNotes}
        onSubmit={(f, counts) => {
          if (filterCount(f) > 0) {
            track("find_searched", { ...findEventProps(f, counts ? counts.exact : undefined), surface });
          }
          router.push(findHref(f));
        }}
      />
    </section>
  );
}

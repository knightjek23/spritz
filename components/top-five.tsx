"use client";

// Top 5: the user's five favorite owned bottles, in their order, pinned to
// the top of the Own tab (app/collection/page.tsx).
//
// Five numbered slots. A filled slot links to the bottle; an empty one
// opens a picker of owned bottles. "Edit" opens a sheet to reorder (up /
// down arrows; no drag, which fights page scroll on phones) or remove.
// When the Top 5 is full and the user picks "Add to Top 5" from a card's
// menu, the parent passes that item as `swapFor` and the sheet asks which
// bottle it should replace.
//
// This component holds no saved state. The order lives on the collection
// items (top5_rank, migration 0050); every change goes through `onSave`
// with the complete new order, and the parent updates its list.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { BottleImage } from "@/components/bottle-image";

export interface TopFiveItem {
  /** Collection item id. */
  id: string;
  top5_rank?: number | null;
  fragrance: { id: string; name: string; house: string; bottle_image_url?: string | null };
}

const SLOTS = 5;

/** The items holding a rank, in rank order. */
export function topFiveOf<T extends TopFiveItem>(items: T[]): T[] {
  return items
    .filter((it) => it.top5_rank != null)
    .sort((a, b) => (a.top5_rank as number) - (b.top5_rank as number))
    .slice(0, SLOTS);
}

export function TopFive({
  items,
  onSave,
  swapFor,
  onSwapClose,
  error,
}: {
  /** Every owned item. */
  items: TopFiveItem[];
  /** Persist a complete new order of collection item ids. */
  onSave: (ids: string[]) => void;
  /** Item the user wants in a full Top 5; opens the "replace which?" sheet. */
  swapFor: TopFiveItem | null;
  onSwapClose: () => void;
  /** The last save failed. */
  error: boolean;
}) {
  const top = topFiveOf(items);
  const ids = top.map((t) => t.id);
  const rest = items.filter((it) => !ids.includes(it.id));

  const [sheet, setSheet] = useState<"pick" | "edit" | null>(null);
  // Edit works on a draft so several moves save as one write on Done.
  const [draft, setDraft] = useState<string[]>([]);
  const byId = new Map(items.map((it) => [it.id, it]));

  function openEdit() {
    setDraft(ids);
    setSheet("edit");
  }
  function move(i: number, by: -1 | 1) {
    setDraft((d) => {
      const j = i + by;
      if (j < 0 || j >= d.length) return d;
      const next = [...d];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }
  function finishEdit() {
    if (draft.join() !== ids.join()) onSave(draft);
    setSheet(null);
  }

  return (
    <section className="mb-6" aria-labelledby="top5-heading">
      <div className="flex items-baseline justify-between mb-3">
        <h2 id="top5-heading" className="font-display text-xl">
          Top 5
        </h2>
        {top.length > 0 && (
          <button
            type="button"
            onClick={openEdit}
            className="text-sm text-emerald underline underline-offset-4 hover:text-emerald/80"
          >
            Edit
          </button>
        )}
      </div>

      <ol className="grid grid-cols-5 gap-2">
        {Array.from({ length: SLOTS }, (_, i) => {
          const it = top[i];
          return (
            <li key={it?.id ?? `empty-${i}`} className="min-w-0">
              {it ? (
                <Link href={`/fragrance/${it.fragrance.id}`} className="block group">
                  <div className="relative aspect-[3/4] bg-paper border border-ink/10 overflow-hidden isolate mb-1">
                    <BottleImage
                      src={it.fragrance.bottle_image_url}
                      house={it.fragrance.house}
                      name={it.fragrance.name}
                      sizes="72px"
                      className="object-contain mix-blend-multiply p-1"
                    />
                    <span className="absolute top-1 left-1 px-1 py-0.5 bg-cream/90 font-mono text-[10px] leading-none text-ink">
                      #{i + 1}
                    </span>
                  </div>
                  <p className="text-[11px] leading-tight text-ink truncate group-hover:text-emerald transition-colors">
                    {it.fragrance.name}
                  </p>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => setSheet("pick")}
                  aria-label={`Add a bottle to your Top 5, slot ${i + 1}`}
                  className="w-full aspect-[3/4] border border-dashed border-ink/25 flex flex-col items-center justify-center gap-1 text-slate hover:bg-ink/5 transition"
                >
                  <span className="font-mono text-[10px] leading-none">#{i + 1}</span>
                  <span className="text-xl leading-none" aria-hidden>
                    +
                  </span>
                </button>
              )}
            </li>
          );
        })}
      </ol>

      {error && (
        <p role="alert" className="text-sm text-burgundy mt-2">
          Couldn&apos;t save your Top 5. Check your connection and try again.
        </p>
      )}

      {sheet === "pick" && (
        <Sheet label="Pick a bottle for your Top 5" onClose={() => setSheet(null)}>
          <SheetTitle>Pick a bottle</SheetTitle>
          {rest.length === 0 ? (
            <p className="px-6 pb-2 text-sm text-slate leading-relaxed">
              Every bottle you own is already in your Top 5.
            </p>
          ) : (
            <ul className="px-2 max-h-[55vh] overflow-y-auto">
              {rest.map((it) => (
                <li key={it.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSave([...ids, it.id]);
                      setSheet(null);
                    }}
                    className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-ink/5 transition"
                  >
                    <Thumb item={it} />
                    <BottleText item={it} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Sheet>
      )}

      {sheet === "edit" && (
        <Sheet label="Edit your Top 5" onClose={finishEdit}>
          <SheetTitle>Edit your Top 5</SheetTitle>
          {draft.length === 0 ? (
            <p className="px-6 pb-2 text-sm text-slate leading-relaxed">
              Your Top 5 is empty. Tap Done, then add bottles from the slots.
            </p>
          ) : (
            <ol className="px-2">
              {draft.map((id, i) => {
                const it = byId.get(id);
                if (!it) return null;
                return (
                  <li key={id} className="flex items-center gap-3 px-4 py-2">
                    <span className="w-6 font-mono text-xs text-slate">#{i + 1}</span>
                    <Thumb item={it} />
                    <BottleText item={it} />
                    <IconButton label={`Move ${it.fragrance.name} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                      <path d="M6 15l6-6 6 6" />
                    </IconButton>
                    <IconButton
                      label={`Move ${it.fragrance.name} down`}
                      disabled={i === draft.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      <path d="M6 9l6 6 6-6" />
                    </IconButton>
                    <IconButton
                      label={`Remove ${it.fragrance.name} from your Top 5`}
                      onClick={() => setDraft((d) => d.filter((x) => x !== id))}
                    >
                      <path d="M6 6l12 12M18 6L6 18" />
                    </IconButton>
                  </li>
                );
              })}
            </ol>
          )}
          <div className="px-6 pt-4">
            <button
              type="button"
              onClick={finishEdit}
              className="w-full py-3 bg-emerald text-cream text-sm font-medium hover:bg-emerald/90 transition"
            >
              Done
            </button>
          </div>
        </Sheet>
      )}

      {swapFor && (
        <Sheet label="Your Top 5 is full" onClose={onSwapClose}>
          <SheetTitle>Your Top 5 is full</SheetTitle>
          <p className="px-6 pb-2 text-sm text-slate leading-relaxed">
            Pick the bottle {swapFor.fragrance.name} should replace.
          </p>
          <ol className="px-2">
            {top.map((it, i) => (
              <li key={it.id}>
                <button
                  type="button"
                  onClick={() => {
                    onSave(ids.map((x) => (x === it.id ? swapFor.id : x)));
                    onSwapClose();
                  }}
                  className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-ink/5 transition"
                >
                  <span className="w-6 font-mono text-xs text-slate">#{i + 1}</span>
                  <Thumb item={it} />
                  <BottleText item={it} />
                  <span className="text-sm text-emerald shrink-0">Replace</span>
                </button>
              </li>
            ))}
          </ol>
        </Sheet>
      )}
    </section>
  );
}

function Thumb({ item }: { item: TopFiveItem }) {
  return (
    <div className="shrink-0 w-10 h-14 relative isolate bg-paper overflow-hidden">
      <BottleImage
        src={item.fragrance.bottle_image_url}
        house={item.fragrance.house}
        name={item.fragrance.name}
        sizes="40px"
        className="object-contain mix-blend-multiply p-1"
      />
    </div>
  );
}

function BottleText({ item }: { item: TopFiveItem }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="font-medium truncate">{item.fragrance.name}</div>
      <div className="text-xs text-slate truncate">{item.fragrance.house}</div>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="shrink-0 w-10 h-10 flex items-center justify-center border border-ink/15 text-ink hover:bg-ink/5 transition disabled:opacity-30"
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        {children}
      </svg>
    </button>
  );
}

function SheetTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="font-display text-xl px-6 pb-3">{children}</h3>;
}

// Bottom sheet, same construction as CardMenu's: portaled to <body> so no
// transformed ancestor can trap position: fixed, scrim tap and Esc close
// it, and the page behind does not scroll while it is open.
function Sheet({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // onClose is a new function every render (the Edit sheet's closes over
  // the current draft). The ref lets Esc call the latest one without
  // re-running the scroll lock on every render.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  if (!mounted) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex flex-col justify-end"
      style={{ paddingBottom: "var(--safe-bottom)" }}
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-ink/30" aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
        className="relative bg-cream pt-2 pb-6 shadow-2xl animate-spritz-sheet-rise mx-auto w-full max-w-md"
      >
        <div className="mx-auto w-10 h-1 bg-ink/20 mb-4" aria-hidden />
        {children}
      </div>
    </div>,
    document.body,
  );
}

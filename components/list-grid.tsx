"use client";

// The grid on a View all page (app/lists/[slug]). Two columns of the same
// cards the rows use. Lists with a Men / Women split get the same pill
// toggle as the rows; both sides arrive in one payload, so switching is
// instant, and the side is kept in the URL (?g=women) so a shared link or
// a refresh lands on the same side.

import { useState } from "react";
import { FragranceCard, type ScrollerRow } from "@/components/fragrance-card";

type Side = "men" | "women";

export function ListGrid({
  rows,
  men,
  women,
  ranked,
  initialSide = "men",
  title,
}: {
  /** A list with no split. */
  rows?: ScrollerRow[];
  /** A list split by Men / Women. */
  men?: ScrollerRow[];
  women?: ScrollerRow[];
  ranked: boolean;
  initialSide?: Side;
  title: string;
}) {
  const split = !rows;
  const sides = split
    ? (["men", "women"] as Side[]).filter((s) => ((s === "men" ? men : women) ?? []).length > 0)
    : [];
  const [active, setActive] = useState<Side>(sides.includes(initialSide) ? initialSide : sides[0] ?? "men");
  const shown = rows ?? (active === "men" ? men : women) ?? [];

  function pick(s: Side) {
    setActive(s);
    const url = new URL(window.location.href);
    url.searchParams.set("g", s);
    window.history.replaceState(null, "", url);
  }

  if (shown.length === 0) {
    return (
      <p className="text-sm text-slate leading-relaxed">
        Nothing on this list right now. It fills in as new data arrives, so check back soon.
      </p>
    );
  }

  return (
    <>
      {sides.length > 1 && (
        <div role="tablist" aria-label={`${title} for men or women`} className="flex gap-2 mb-6">
          {sides.map((s) => {
            const selected = s === active;
            return (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => pick(s)}
                className={
                  "w-24 h-8 inline-flex items-center justify-center text-sm rounded-full border transition " +
                  (selected
                    ? "bg-emerald border-emerald text-cream"
                    : "bg-paper border-ink/10 text-ink hover:brightness-95")
                }
              >
                {s === "men" ? "Men" : "Women"}
              </button>
            );
          })}
        </div>
      )}

      <p className="font-mono text-xs uppercase tracking-widest text-slate mb-4">
        {shown.length} fragrance{shown.length === 1 ? "" : "s"}
      </p>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-6">
        {shown.map((f, i) => (
          <li key={f.id} className="min-w-0">
            <FragranceCard row={f} rank={ranked ? i + 1 : undefined} />
          </li>
        ))}
      </ul>
    </>
  );
}

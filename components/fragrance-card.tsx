// The bottle card every list surface shares: horizontal scrollers and the
// /lists/[slug] grid. No hooks, so it renders from server and client
// components alike. The caller's <li> sets the width.

import Link from "next/link";
import { BottleImage } from "@/components/bottle-image";

export interface ScrollerRow {
  id: string;
  name: string;
  house: string;
  bottle_image_url: string | null;
  /** Optional third line under the name ("From $38", "Alternative to X"). */
  caption?: string | null;
}

export function FragranceCard({
  row,
  rank,
  showHouse = true,
}: {
  row: ScrollerRow;
  /** Shows the #n chip when set. */
  rank?: number;
  showHouse?: boolean;
}) {
  return (
    <Link href={`/fragrance/${row.id}`} className="block group">
      {/* isolate + mix-blend-multiply (inside BottleImage) dissolves the
          photo's white background into the paper card. */}
      <div className="relative aspect-square rounded-xl overflow-hidden bg-paper border border-ink/10 mb-2 isolate">
        <BottleImage src={row.bottle_image_url} house={row.house} name={row.name} />
        {rank !== undefined && (
          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 bg-cream/90 backdrop-blur-sm rounded-full font-mono text-[10px] text-ink">
            #{rank}
          </span>
        )}
      </div>
      {showHouse && (
        <p className="font-mono text-[10px] uppercase tracking-wider text-slate truncate">
          {row.house}
        </p>
      )}
      <p className="font-display text-sm leading-tight truncate group-hover:text-emerald transition-colors">
        {row.name}
      </p>
      {row.caption && <p className="text-xs text-slate truncate mt-0.5">{row.caption}</p>}
    </Link>
  );
}

/** A list row's last card: opens the full list at /lists/[slug]. */
export interface ViewAll {
  href: string;
  /** How many fragrances the full list holds. Always the real count. */
  count: number;
}

export function ViewAllCard({ href, count }: ViewAll) {
  return (
    <Link href={href} className="block group" aria-label={`View all ${count} fragrances`}>
      <div className="aspect-square bg-paper border border-ink/10 mb-2 flex flex-col items-center justify-center gap-2 group-hover:brightness-95 transition">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-6 h-6 text-emerald"
          aria-hidden
        >
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
        <span className="font-display text-sm text-ink">View all</span>
      </div>
      <p className="font-mono text-[10px] uppercase tracking-wider text-slate truncate">
        {count} fragrances
      </p>
    </Link>
  );
}

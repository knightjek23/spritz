// "This week" block at the top of /account/history (D40). Server-rendered.
//
// The Sunday recap notification opens /account/history?recap=week, and
// this is what it lands on: days logged and bottles worn over the last
// seven local days, the most reached-for bottle, and one pick for next
// week (the top of the home feed's "Try next" list). Shows only with the
// param, so the history page itself is unchanged.

import Link from "next/link";
import { BottleImage } from "@/components/bottle-image";
import type { WearEntry } from "@/lib/wear-log";

export interface RecapPick {
  id: string;
  name: string;
  house: string;
  bottle_image_url: string | null;
}

export function WeekRecap({
  entries,
  fromDay,
  toDay,
  pick,
}: {
  entries: WearEntry[];
  fromDay: string;
  toDay: string;
  pick: RecapPick | null;
}) {
  const week = entries.filter((e) => e.wornOn >= fromDay && e.wornOn <= toDay);
  const days = new Set(week.map((e) => e.wornOn)).size;
  if (days === 0) return null;

  const byBottle = new Map<string, { name: string; days: Set<string> }>();
  for (const e of week) {
    const cur = byBottle.get(e.fragrance.id) ?? { name: e.fragrance.name, days: new Set<string>() };
    cur.days.add(e.wornOn);
    byBottle.set(e.fragrance.id, cur);
  }
  const ranked = [...byBottle.values()].sort((a, b) => b.days.size - a.days.size || a.name.localeCompare(b.name));
  const top = ranked[0];

  return (
    <section className="mb-8 border border-ink/10 bg-paper px-4 py-5">
      <p className="font-mono text-xs uppercase tracking-widest text-slate">This week</p>
      <h2 className="font-display text-3xl leading-[0.95] mt-2">
        {days} day{days === 1 ? "" : "s"} logged, {ranked.length} bottle{ranked.length === 1 ? "" : "s"}.
      </h2>
      {top && (
        <p className="mt-2 text-sm text-slate">
          Most reached for: <span className="text-ink">{top.name}</span> ({top.days.size} day
          {top.days.size === 1 ? "" : "s"}).
        </p>
      )}

      {pick && (
        <Link href={`/fragrance/${pick.id}`} className="mt-5 flex items-center gap-3 group">
          <div className="shrink-0 w-12 h-16 relative">
            <BottleImage
              src={pick.bottle_image_url}
              house={pick.house}
              name={pick.name}
              sizes="48px"
              className="object-contain mix-blend-multiply"
            />
          </div>
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate">One for next week</p>
            <p className="font-medium truncate group-hover:underline underline-offset-4">{pick.name}</p>
            <p className="text-xs text-slate truncate">{pick.house}</p>
          </div>
        </Link>
      )}
    </section>
  );
}

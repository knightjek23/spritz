// /lists/[slug]: the full version of a special fragrance list. Every
// "View all" card on the home feed and the Library lands here.
//
// Server Component. Which lists exist, their titles and their data all
// come from lib/lists/registry.ts, the same loaders the rows use. The
// loaders are cached (15 min to 1 hour), so this page is cheap even
// though reading ?g= and the Pro check make it render per request.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getListDef, listTitle } from "@/lib/lists/registry";
import { isProUser } from "@/lib/entitlement";
import { ListGrid } from "@/components/list-grid";
import { ProLocked } from "@/components/pro-locked";
import { ProGateTracker } from "@/components/pro-gate-tracker";
import { preferredSide } from "@/lib/user-gender";

export function generateMetadata({ params }: { params: { slug: string } }): Metadata {
  const def = getListDef(params.slug);
  if (!def) return {};
  const title = listTitle(def);
  return {
    title,
    description: def.subline ?? `${title}: the full list in the Spritz fragrance library.`,
    alternates: { canonical: `/lists/${def.slug}` },
    robots: def.noindex ? { index: false } : undefined,
  };
}

export default async function ListPage({
  params,
  searchParams,
}: {
  params: { slug: string };
  searchParams: { g?: string };
}) {
  const def = getListDef(params.slug);
  if (!def) notFound();
  const title = listTitle(def);

  // Pro lists: check before loading, so the picks never reach a free page.
  const locked = !!def.pro && !(await isProUser());
  const data = locked ? null : await def.load();

  return (
    <article className="mx-auto max-w-md px-6 pt-4 pb-10">
      <p className="mb-4">
        <Link
          href="/library"
          className="font-mono text-xs uppercase tracking-widest text-slate hover:text-ink"
        >
          ← Library
        </Link>
      </p>

      <header className="mb-6">
        <h1 className="font-display text-4xl leading-tight">{title}</h1>
        {def.subline && <p className="text-slate text-base mt-2 leading-relaxed">{def.subline}</p>}
      </header>

      {locked && def.pro && (
        <>
          <ProLocked feature={def.pro.feature} body={def.pro.body} />
          <ProGateTracker feature={def.pro.feature} state="locked" />
        </>
      )}

      {data?.kind === "flat" && <ListGrid rows={data.rows} ranked={def.ranked} title={title} />}
      {data?.kind === "gendered" && (
        <ListGrid
          men={data.men}
          women={data.women}
          ranked={def.ranked}
          // ?g= wins (it is the side that was showing on the row). With
          // no ?g, open on the signed-in person's own side (D46).
          initialSide={
            searchParams.g === "women"
              ? "women"
              : searchParams.g === "men"
                ? "men"
                : (await preferredSide()) ?? "men"
          }
          title={title}
        />
      )}
    </article>
  );
}

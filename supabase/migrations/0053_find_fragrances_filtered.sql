-- =====================================================================
-- 0053_find_fragrances_filtered.sql
--
-- "Find a fragrance" (D45): one query behind the filter section on Home
-- and Library and the /find results page.
--
--   find_fragrances_filtered(p_genders, p_house_slugs, p_families,
--                            p_notes, p_limit, p_offset)
--
-- How the filters combine:
--   p_genders      any of. Exact: 'masculine' does not include 'unisex'.
--   p_house_slugs  any of. Canonical slug plus alias spellings, matched
--                  through house_slug() (0035), same as the house pages.
--   p_families     all of. Canonical family slugs, matched through
--                  normalize_family() (0009), same as the family pages.
--   p_notes        a JSON array with one inner array per picked note; the
--                  inner array holds every catalog spelling of that note
--                  (lowercase), e.g. [["frankincense"],["myrrh","myrhh"]].
--                  A bottle "has" a note when it carries any spelling.
--   Across groups everything must hold.
--
-- Notes also decide the two result groups:
--   exact   the bottle carries every picked note (or no notes were picked)
--   close   three or more notes were picked and the bottle is missing
--           exactly one. With one or two notes there is no close group.
-- Exact rows come first, then close rows, each by popularity. `matched`
-- lists which picked notes (0-based, in p_notes order) the bottle carries,
-- so the list can strike through the one it lacks.
--
-- exact_count and close_count are the full counts, the same on every row,
-- so the page can say "5 with all 3 notes, 124 close" and page 50 at a
-- time. The ORDER BY ends on id so paging is stable (see 0041).
--
-- Slim rows on purpose: only what the list renders. No table changes.
-- =====================================================================

create or replace function public.find_fragrances_filtered(
  p_genders     text[] default '{}',
  p_house_slugs text[] default '{}',
  p_families    text[] default '{}',
  p_notes       jsonb  default '[]'::jsonb,
  p_limit       int    default 50,
  p_offset      int    default 0
)
returns table (
  id               uuid,
  name             text,
  house            text,
  year             int,
  bottle_image_url text,
  popularity_rank  int,
  matched          int[],
  match_count      int,
  exact_count      bigint,
  close_count      bigint
)
language sql
stable
as $$
  with note_groups as (
    select
      (t.ord - 1)::int as idx,
      array(
        select lower(btrim(x))
        from jsonb_array_elements_text(t.g) x
        where btrim(x) <> ''
      ) as names
    from jsonb_array_elements(coalesce(p_notes, '[]'::jsonb)) with ordinality as t(g, ord)
    where jsonb_typeof(t.g) = 'array'
  ),
  n as (
    select count(*)::int as total from note_groups
  ),
  candidates as (
    select
      f.id, f.name, f.house, f.year, f.bottle_image_url, f.popularity_rank,
      coalesce(f.top_notes,  '[]'::jsonb)
        || coalesce(f.mid_notes,  '[]'::jsonb)
        || coalesce(f.base_notes, '[]'::jsonb) as all_notes
    from public.fragrances f
    where (
        cardinality(coalesce(p_genders, '{}'::text[])) = 0
        or f.gender in (select lower(g) from unnest(p_genders) g)
      )
      and (
        cardinality(coalesce(p_house_slugs, '{}'::text[])) = 0
        or public.house_slug(f.house) = any(p_house_slugs)
      )
      -- Every picked family must be one of the bottle's families.
      and not exists (
        select 1
        from unnest(coalesce(p_families, '{}'::text[])) pf
        where not exists (
          select 1
          from unnest(coalesce(f.family, array[]::text[])) fam
          where public.normalize_family(fam) = lower(pf)
        )
      )
  ),
  scored as (
    select
      c.id, c.name, c.house, c.year, c.bottle_image_url, c.popularity_rank,
      array(
        select g.idx
        from note_groups g
        where exists (
          select 1
          from jsonb_array_elements(c.all_notes) x
          where lower(x->>'name') = any(g.names)
        )
        order by g.idx
      ) as matched
    from candidates c
  ),
  kept as (
    select s.*, cardinality(s.matched) as match_count
    from scored s, n
    where n.total = 0
       or cardinality(s.matched) = n.total
       or (n.total >= 3 and cardinality(s.matched) = n.total - 1)
  )
  select
    k.id, k.name, k.house, k.year, k.bottle_image_url, k.popularity_rank,
    k.matched, k.match_count,
    count(*) filter (where k.match_count =  n.total) over () as exact_count,
    count(*) filter (where k.match_count <> n.total) over () as close_count
  from kept k, n
  order by k.match_count desc, k.popularity_rank asc nulls last, k.name asc, k.id asc
  limit greatest(p_limit, 0)
  offset greatest(p_offset, 0);
$$;

grant execute on function public.find_fragrances_filtered(text[], text[], text[], jsonb, int, int)
  to anon, authenticated, service_role;

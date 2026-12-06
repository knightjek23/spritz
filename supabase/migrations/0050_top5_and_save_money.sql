-- 0050_top5_and_save_money.sql
--
-- Two features, one migration (decision D41, spec
-- docs/superpowers/specs/2026-12-05-top5-save-money-view-all-design.md):
--
--   A. "Save money, smell great": two read-only functions that feed the
--      list (lib/discovery/lists.ts). Affordable bottles by 100 ml price,
--      and known alternatives ("dupes") to pricier popular bottles.
--   B. Top 5 on the Owned shelf: a rank column on collection_items and one
--      function that rewrites a user's five in a single transaction.
--
-- Safe to re-run. Nothing here changes existing rows.

-- ---------------------------------------------------------------------------
-- A1. Affordable fragrances.
--
-- Price priority is the one find_cost_effective_options uses (0039): a live
-- retailer offer first, then reference prices by trust. Only two sources
-- qualify a bottle here: 'offer' and the confident 'gpt_estimate'. The
-- rougher fill tiers (house_median, house_estimate, gpt_guess) are too loose
-- to put a bottle on a "costs less" list.
--
-- USD only, so "$60" means one thing. Offers carry no size and are treated
-- as the standard 100 ml bottle, the same assumption 0038 makes. The floor
-- (p_min_price) keeps travel sprays and samples, which some feeds list as
-- the product, from passing as cheap full bottles.
-- ---------------------------------------------------------------------------
create or replace function public.list_affordable_fragrances(
  p_max_price numeric default 60,
  p_limit     int     default 600,
  p_min_price numeric default 15
)
returns table (
  id               uuid,
  name             text,
  house            text,
  bottle_image_url text,
  gender           text,
  popularity_rank  int,
  price            numeric,   -- for 100 ml, USD
  price_source     text       -- 'offer' | 'gpt_estimate'
)
language sql
stable
as $$
  with best_price as (
    select distinct on (fragrance_id)
      fragrance_id, price100, price_source
    from (
      select fragrance_id, price as price100, 'offer'::text as price_source, 0 as pri
      from public.fragrance_offers
      where price is not null and in_stock and currency = 'USD'
      union all
      select fragrance_id, price_per_ml * 100, source,
             case source
               when 'gpt_estimate'   then 1
               when 'house_median'   then 2
               when 'house_estimate' then 3
               when 'gpt_guess'      then 4
               else 9
             end
      from public.fragrance_prices
      where currency = 'USD'
    ) x
    order by fragrance_id, pri, price100
  )
  select
    f.id, f.name, f.house, f.bottle_image_url, f.gender, f.popularity_rank,
    round(b.price100, 2) as price,
    b.price_source
  from public.fragrances f
  join best_price b on b.fragrance_id = f.id
  where f.popularity_rank is not null
    and f.bottle_image_url is not null
    and b.price_source in ('offer', 'gpt_estimate')
    and b.price100 between p_min_price and p_max_price
  order by f.popularity_rank asc
  limit p_limit;
$$;

-- ---------------------------------------------------------------------------
-- A2. Known alternatives.
--
-- fragrances.dupes is a jsonb array of { house, name, source, confidence }
-- stored on the ORIGINAL bottle (0002). This turns it around: every catalog
-- bottle that is listed as an alternative to a ranked original, with the
-- most popular original it stands in for. Matching is exact on name + house
-- (case and outer whitespace ignored); an entry that names a bottle the
-- catalog does not carry is skipped, because a card needs a page to open.
-- AI-written entries need confidence >= 0.7; editorial entries always count.
-- ---------------------------------------------------------------------------
create or replace function public.list_dupe_alternatives(
  p_limit int default 400
)
returns table (
  id               uuid,
  name             text,
  house            text,
  bottle_image_url text,
  gender           text,
  popularity_rank  int,
  original_id      uuid,
  original_name    text,
  original_rank    int
)
language sql
stable
as $$
  select * from (
    select distinct on (d.id)
      d.id, d.name, d.house, d.bottle_image_url, d.gender, d.popularity_rank,
      o.id   as original_id,
      o.name as original_name,
      o.popularity_rank as original_rank
    from public.fragrances o
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(o.dupes) = 'array' then o.dupes else '[]'::jsonb end
    ) as e
    join public.fragrances d
      on lower(btrim(d.name))  = lower(btrim(e->>'name'))
     and lower(btrim(d.house)) = lower(btrim(e->>'house'))
    where o.popularity_rank is not null
      and d.id <> o.id
      and d.bottle_image_url is not null
      and (
        coalesce(e->>'source', 'editorial') <> 'ai'
        or coalesce((e->>'confidence')::real, 0) >= 0.7
      )
    order by d.id, o.popularity_rank asc
  ) x
  order by x.original_rank asc
  limit p_limit;
$$;

-- Server-only, like the other list functions: the app reads them with the
-- service role and caches the result.
revoke execute on function public.list_affordable_fragrances(numeric, int, numeric) from anon, authenticated;
grant  execute on function public.list_affordable_fragrances(numeric, int, numeric) to service_role;
revoke execute on function public.list_dupe_alternatives(int) from anon, authenticated;
grant  execute on function public.list_dupe_alternatives(int) to service_role;

-- ---------------------------------------------------------------------------
-- B. Top 5.
--
-- top5_rank is 1..5 on at most five of a user's rows, null everywhere else.
-- The partial unique index is the guarantee that two bottles can never hold
-- the same slot. Only 'own' rows may carry a rank. A bottle's status never
-- changes in place (own / tried / wishlist are separate rows), and deleting
-- the row removes it from the Top 5 with it.
-- ---------------------------------------------------------------------------
alter table public.collection_items
  add column if not exists top5_rank smallint;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'collection_items_top5_rank_check'
  ) then
    alter table public.collection_items
      add constraint collection_items_top5_rank_check
      check (top5_rank is null or (top5_rank between 1 and 5 and status = 'own'));
  end if;
end $$;

create unique index if not exists collection_items_top5_unique
  on public.collection_items (user_id, top5_rank)
  where top5_rank is not null;

-- Rewrite a user's Top 5 in one transaction: p_ids is the new order, first
-- = #1. An empty array clears it. Raises if an id is not one of the user's
-- owned rows, so a bad request changes nothing.
create or replace function public.set_collection_top5(
  p_user_id uuid,
  p_ids     uuid[]
)
returns void
language plpgsql
as $$
begin
  if coalesce(array_length(p_ids, 1), 0) > 5 then
    raise exception 'top5_too_many';
  end if;

  if exists (
    select 1
    from unnest(p_ids) as x(id)
    left join public.collection_items c
      on c.id = x.id and c.user_id = p_user_id and c.status = 'own'
    where c.id is null
  ) then
    raise exception 'top5_not_owned';
  end if;

  update public.collection_items
     set top5_rank = null
   where user_id = p_user_id and top5_rank is not null;

  update public.collection_items c
     set top5_rank = x.ord
    from unnest(p_ids) with ordinality as x(id, ord)
   where c.id = x.id and c.user_id = p_user_id;
end;
$$;

revoke execute on function public.set_collection_top5(uuid, uuid[]) from anon, authenticated;
grant  execute on function public.set_collection_top5(uuid, uuid[]) to service_role;

-- Checks after applying:
--
-- How deep is the Save money pool, and how much of it is a real offer?
--   select price_source, count(*) from public.list_affordable_fragrances(60, 5000) group by 1;
--   select count(*) from public.list_dupe_alternatives(5000);

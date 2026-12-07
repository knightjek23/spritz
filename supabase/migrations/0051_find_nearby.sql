-- 0051_find_nearby.sql
--
-- Find it nearby (D42). Spec: docs/superpowers/specs/2026-12-06-find-nearby-design.md
--
-- The fragrance page gains a "Find it nearby" row: a location or ZIP in,
-- the closest stores that carry the house out. Three tables and one read
-- function, plus two service-role functions the importers use so a refresh
-- is a single transaction.
--
-- What this does NOT model: stock. A row in house_stockists says a retailer
-- carries the house, nothing about one bottle in one store. The page says
-- so and sends people to the retailer to check.
--
-- Everything here is additive. The page hides the row until
-- house_stockists has a row for the house, so this is safe to apply before
-- any data is imported.

-- ---------------------------------------------------------------------------
-- stores: one row per physical store.
--
-- Seeded from All The Places (CC0) by scripts/import-stores.ts and replaced
-- per retailer on each refresh. `retailer` is the key from
-- lib/stores/retailers.ts ("sephora", "ulta"), free text so a new retailer
-- is a code change and an import, not a migration.
-- ---------------------------------------------------------------------------
create table if not exists public.stores (
  id          uuid primary key default gen_random_uuid(),
  retailer    text not null,
  -- The part of the name that tells two stores apart ("South Coast Plaza").
  -- Null when the source gives only the chain name.
  name        text,
  address     text not null,
  city        text not null,
  state       text,
  postal_code text,
  country     text not null default 'US',
  lat         double precision not null check (lat between -90 and 90),
  lng         double precision not null check (lng between -180 and 180),
  phone       text,
  -- Where the row came from ("alltheplaces") and its id there
  -- ("sephora_us_ca:1234"), so a refresh can be traced back.
  source      text not null,
  source_ref  text not null,
  updated_at  timestamptz not null default now(),
  unique (source, source_ref)
);

-- The lookup filters by a bounding box first, then by retailer.
create index if not exists stores_lat_lng_idx on public.stores (lat, lng);
create index if not exists stores_retailer_idx on public.stores (retailer);

alter table public.stores enable row level security;

drop policy if exists "stores_public_read" on public.stores;
create policy "stores_public_read"
  on public.stores
  for select
  to anon, authenticated
  using (true);

-- ---------------------------------------------------------------------------
-- house_stockists: which retailers carry which house.
--
-- house_slug is public.house_slug(house) (migration 0035), because house is
-- free text on fragrances. Every row carries the page that backs it: the
-- retailer's brand page or the brand's own where-to-buy page. No source, no
-- row, and the check constraint holds that line.
-- ---------------------------------------------------------------------------
create table if not exists public.house_stockists (
  house_slug  text not null,
  retailer    text not null,
  source_url  text not null check (source_url ~ '^https://'),
  -- 'most': the house is in most of this retailer's stores.
  -- 'select': only some stores carry it (a niche house, a flagship-only
  -- counter). The page lists these after the 'most' stores and says
  -- "Select stores. Call ahead." (spec section 12.1).
  coverage    text not null default 'most' check (coverage in ('most', 'select')),
  verified_at date not null default current_date,
  primary key (house_slug, retailer)
);

-- Safe to run over an earlier copy of this file that had no coverage
-- column: add it, and its check, only if they are missing.
alter table public.house_stockists
  add column if not exists coverage text not null default 'most';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'house_stockists_coverage_check'
  ) then
    alter table public.house_stockists
      add constraint house_stockists_coverage_check check (coverage in ('most', 'select'));
  end if;
end $$;

alter table public.house_stockists enable row level security;

drop policy if exists "house_stockists_public_read" on public.house_stockists;
create policy "house_stockists_public_read"
  on public.house_stockists
  for select
  to anon, authenticated
  using (true);

-- ---------------------------------------------------------------------------
-- zip_centroids: a point for each US ZIP code, from the Census ZCTA
-- gazetteer file (public domain). Loaded once by
-- scripts/import-zip-centroids.ts.
-- ---------------------------------------------------------------------------
create table if not exists public.zip_centroids (
  zip text primary key check (zip ~ '^[0-9]{5}$'),
  lat double precision not null,
  lng double precision not null
);

alter table public.zip_centroids enable row level security;

drop policy if exists "zip_centroids_public_read" on public.zip_centroids;
create policy "zip_centroids_public_read"
  on public.zip_centroids
  for select
  to anon, authenticated
  using (true);

-- ---------------------------------------------------------------------------
-- stores_near: the closest stores that carry a house.
--
-- Bounding box first (uses stores_lat_lng_idx), great-circle distance
-- second. 69.0 is miles per degree of latitude; a degree of longitude
-- shrinks by cos(latitude), floored so the box cannot blow up near a pole.
-- ---------------------------------------------------------------------------
-- Dropped first because the return columns changed (coverage was added),
-- and Postgres will not replace a function with a different return type.
drop function if exists public.stores_near(text, double precision, double precision, double precision, int);

create or replace function public.stores_near(
  p_house_slug text,
  p_lat        double precision,
  p_lng        double precision,
  p_max_miles  double precision default 50,
  p_limit      int default 10
)
returns table (
  id          uuid,
  retailer    text,
  name        text,
  address     text,
  city        text,
  state       text,
  postal_code text,
  lat         double precision,
  lng         double precision,
  phone       text,
  miles       double precision,
  coverage    text
)
language sql
stable
as $$
  with carried as (
    select hs.retailer, hs.coverage
    from public.house_stockists hs
    where hs.house_slug = public.house_slug(p_house_slug)
  ),
  boxed as (
    select s.*, c.coverage
    from public.stores s
    join carried c on c.retailer = s.retailer
    where s.lat between p_lat - (p_max_miles / 69.0) and p_lat + (p_max_miles / 69.0)
      and s.lng between p_lng - (p_max_miles / (69.0 * greatest(cos(radians(p_lat)), 0.1)))
                    and p_lng + (p_max_miles / (69.0 * greatest(cos(radians(p_lat)), 0.1)))
  ),
  measured as (
    select b.*,
      3958.8 * 2 * asin(least(1, sqrt(
        power(sin(radians(b.lat - p_lat) / 2), 2)
        + cos(radians(p_lat)) * cos(radians(b.lat))
          * power(sin(radians(b.lng - p_lng) / 2), 2)
      ))) as miles
    from boxed b
  )
  select m.id, m.retailer, m.name, m.address, m.city, m.state, m.postal_code,
         m.lat, m.lng, m.phone, m.miles, m.coverage
  from measured m
  where m.miles <= p_max_miles
  -- Stores we are confident about first, closest first; "select" stores
  -- after them. A sure thing further away beats a maybe next door.
  order by (m.coverage = 'select') asc, m.miles asc, m.id asc
  limit greatest(1, least(p_limit, 50));
$$;

grant execute on function public.stores_near(text, double precision, double precision, double precision, int)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Importer functions, service role only. Each replaces its rows inside one
-- function call, so a failed import leaves the old rows in place rather
-- than an empty table.
-- ---------------------------------------------------------------------------
create or replace function public.replace_retailer_stores(
  p_retailer text,
  p_rows     jsonb
)
returns int
language plpgsql
as $$
declare
  n int;
begin
  delete from public.stores where retailer = p_retailer;

  insert into public.stores
    (retailer, name, address, city, state, postal_code, country, lat, lng, phone, source, source_ref)
  select
    p_retailer,
    nullif(r->>'name', ''),
    r->>'address',
    r->>'city',
    nullif(r->>'state', ''),
    nullif(r->>'postal_code', ''),
    coalesce(nullif(r->>'country', ''), 'US'),
    (r->>'lat')::double precision,
    (r->>'lng')::double precision,
    nullif(r->>'phone', ''),
    r->>'source',
    r->>'source_ref'
  from jsonb_array_elements(p_rows) as r;

  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.replace_retailer_stores(text, jsonb) from public, anon, authenticated;
grant execute on function public.replace_retailer_stores(text, jsonb) to service_role;

create or replace function public.replace_house_stockists(p_rows jsonb)
returns int
language plpgsql
as $$
declare
  n int;
begin
  -- "where true": Supabase rejects an unqualified delete.
  delete from public.house_stockists where true;

  insert into public.house_stockists (house_slug, retailer, source_url, coverage)
  select r->>'house_slug', r->>'retailer', r->>'source_url',
         coalesce(nullif(r->>'coverage', ''), 'most')
  from jsonb_array_elements(p_rows) as r;

  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.replace_house_stockists(jsonb) from public, anon, authenticated;
grant execute on function public.replace_house_stockists(jsonb) to service_role;

-- Checks after the three imports:
--
-- Stores per retailer:
-- select retailer, count(*) from public.stores group by retailer order by 2 desc;
--
-- Houses with at least one stockist, and rows in total:
-- select count(distinct house_slug) as houses, count(*) as rows from public.house_stockists;
--
-- Rows by coverage:
-- select coverage, count(*) from public.house_stockists group by coverage;
--
-- ZIP codes loaded (expect about 33,000):
-- select count(*) from public.zip_centroids;
--
-- Stockist retailers that have no stores loaded (expect zero rows):
-- select distinct hs.retailer from public.house_stockists hs
-- where not exists (select 1 from public.stores s where s.retailer = hs.retailer);
--
-- Dior near South Coast Plaza, Costa Mesa:
-- select retailer, name, city, round(miles::numeric, 1) as miles
-- from public.stores_near('dior', 33.69, -117.89);

-- 0052_offer_landing_url.sql
--
-- Direct product landing for FragranceNet Buy taps (approved 2026-12-07).
--
-- fragrance_offers.product_url for FragranceNet is the feed's legacy path.
-- FragranceNet 301s it to the current product page and that redirect drops
-- impact.com's im_ref click id, so Buy taps have been sent to a text search
-- instead (lib/affiliate.ts). Tested 2026-12-07: a deeplink that lands on
-- the CURRENT product URL keeps im_ref, because no redirect happens.
--
-- landing_url holds that current URL, including its "#<sku>" marker, e.g.
--   https://www.fragrancenet.com/perfume/yves-saint-laurent/cinema/eau-de-parfum#347460
-- Filled by scraper/src/backfill-fragrancenet-landing.ts from the pages
-- scrape-fragrancenet.ts already cached. Null = no verified landing; the
-- Buy tap keeps using search.
--
-- The "#<sku>" is the safety check, not a size preselect: the app only uses
-- landing_url while that SKU equals the SKU in product_url, so an offer that
-- is later repointed to another bottle falls back to search by itself until
-- the backfill runs again. The marker is stripped before redirecting.

alter table public.fragrance_offers
  add column if not exists landing_url text;

comment on column public.fragrance_offers.landing_url is
  'Current retailer product URL incl. #sku (FragranceNet). Used for the Buy redirect only while its sku matches product_url; null = fall back to search.';

-- Coverage after the backfill:
-- select count(*) as fragrancenet_offers,
--        count(landing_url) as with_direct_link
-- from public.fragrance_offers where retailer ilike 'fragrancenet';

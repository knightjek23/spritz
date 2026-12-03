-- =====================================================================
-- 0048 — Push campaigns (D40). Design:
--   docs/superpowers/specs/2026-12-03-push-campaigns-design.md
--
-- users.timezone       IANA zone the app reports on launch/resume, so the
--                      hourly job can send at 8am *local*. Null until the
--                      first heartbeat; the job falls back to Pacific.
-- users.last_active_at Stamped by the same heartbeat (30-minute throttle on
--                      the device). Drives "hasn't come back" (day-1 match)
--                      and "inactive 7+ days" (win-back).
-- users.push_prefs     Per-category switches. Missing key = default:
--                      checkin off, recap / picks / account on.
--
-- The index serves every campaign's "did we already send this" check.
-- All idempotent so a re-run is harmless.
-- =====================================================================

alter table public.users add column if not exists timezone text;
alter table public.users add column if not exists last_active_at timestamptz;
alter table public.users add column if not exists push_prefs jsonb not null default '{}'::jsonb;

create index if not exists push_sends_user_campaign_sent_idx
  on public.push_sends (user_id, campaign, sent_at desc);

create index if not exists users_last_active_idx
  on public.users (last_active_at);

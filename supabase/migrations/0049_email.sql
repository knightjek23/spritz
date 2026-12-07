-- =====================================================================
-- 0049_email.sql
--
-- Lifecycle email (lib/email/*, sent from the hourly cron alongside the
-- push campaigns). Five emails to start:
--   welcome          right after sign-up
--   shelf_nudge      ~1 day after sign-up, only if the shelf is still empty
--   trial_started    when a Pro trial starts
--   trial_midpoint   ~day 2-3 of the trial
--   trial_ending     ~2 days before the trial converts
--
-- email_sends: one row per email handed to Resend. The unique key makes
-- every send idempotent: a cron re-run, a retry or two overlapping runs
-- can never send the same email twice. dedupe_key is 'once' for one-per-
-- person emails and the trial's end time for trial emails, so a second
-- trial (if ever allowed) gets its own set.
--
-- users.email_unsubscribed_at: set by the one-click unsubscribe link
-- (app/api/email/unsubscribe). It stops the optional emails (welcome,
-- shelf nudge, trial midpoint). The trial-started and trial-ending
-- emails are account notices about a charge and still go out.
-- =====================================================================

alter table public.users
  add column if not exists email_unsubscribed_at timestamptz;

create table if not exists public.email_sends (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users(id) on delete cascade,
  campaign    text not null,
  dedupe_key  text not null default 'once',
  sent_at     timestamptz not null default now(),
  resend_id   text,
  status      text not null default 'sent',   -- sent | failed
  error       text,
  unique (user_id, campaign, dedupe_key)
);

create index if not exists email_sends_user_sent_idx
  on public.email_sends (user_id, sent_at desc);

-- Server-only: written and read with the service role. No client access.
alter table public.email_sends enable row level security;

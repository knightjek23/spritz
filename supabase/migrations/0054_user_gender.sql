-- =====================================================================
-- 0054_user_gender.sql
--
-- Gender on the account (D46). Asked once: on /welcome for new accounts,
-- in a one-time sheet for accounts that already exist, and changeable
-- under Account.
--
--   gender           'male' | 'female' | 'other', or NULL when the person
--                    has not said (never asked, or "Prefer not to say").
--   gender_asked_at  when the question was put to them, whatever they
--                    answered. NULL means not asked yet; that is what the
--                    one-time sheet keys on, so it is once per account,
--                    not once per device.
--
-- Used to choose which side of the Men / Women lists opens first
-- (lib/user-gender.ts). Optional, never required, deleted with the row
-- when the account is deleted. No index: it is only ever read by user id.
-- =====================================================================

alter table public.users
  add column if not exists gender text
    check (gender in ('male', 'female', 'other')),
  add column if not exists gender_asked_at timestamptz;

comment on column public.users.gender is
  'Self-reported: male, female or other. NULL = not said (not asked, or preferred not to say). D46.';
comment on column public.users.gender_asked_at is
  'When the gender question was shown and answered or dismissed. NULL = not asked yet. D46.';

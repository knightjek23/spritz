# Plan: push campaigns

Spec: `docs/superpowers/specs/2026-12-03-push-campaigns-design.md`

1. **Data.** `supabase/migrations/0048_push_campaigns.sql` (timezone, last_active_at, push_prefs, push_sends index). Types in `lib/supabase/database.types.ts`.
2. **Pure helpers + tests.**
   - `lib/push-schedule.ts` (local day / hour / weekday for a time zone, window check, back-off rule)
   - `lib/push-prefs.ts` (keys, defaults, campaign → pref and channel)
   - `scripts/test-push-schedule.ts` (`npm run test:push-schedule`)
3. **Shared sender.** `lib/push-deliver.ts` writes the `push_sends` row, sends through APNs or FCM with the campaign's channel, and disables dead tokens. `sendApns` / `sendFcm` take an optional `campaign` (rides in data) and FCM an optional `channelId`.
4. **Client plumbing.**
   - `POST /api/push/heartbeat {tz}` called from the bridge on launch and resume (30-minute throttle)
   - `GET/PATCH /api/push/prefs`
   - `ensureAndroidChannels()` creates the four channels
   - `push_opened` PostHog event in the tap handler
5. **Campaigns.** `lib/push-campaigns.ts` holds `runDay1Match`, `runWeeklyRecap`, `runWinback` and `runCheckin`, plus `runHourly()` in priority order.
6. **Schedule.** `app/api/cron/push-hourly/route.ts` plus 24 daily entries in `vercel.json`.
7. **Existing campaigns.**
   - scan follow-up respects `picks` and ignores exempt campaigns in its cap
   - trial respects `account` and uses `spritz_account`
8. **UI.**
   - `components/push-settings.tsx` gets per-category rows
   - check-in offer in `components/wearing-today.tsx` (`components/checkin-offer.tsx`)
   - shelf-add sheet `components/push-shelf-prompt.tsx`, mounted in `app/layout.tsx`
   - "This week" block on `/account/history?recap=week`
9. **Verify.** Typecheck, the schedule tests, `next build`.
10. **Record.** D40 in `docs/build/decisions.md`, then the hand-off to Josh: apply the migration, then push (Vercel registers the crons on deploy).

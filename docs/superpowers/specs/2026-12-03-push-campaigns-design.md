# Push campaigns: check-in, first match, weekly recap, win-back

- **Date:** 2026-12-03
- **Status:** approved by Josh in chat 2026-12-03 ("sounds good let's build")
- **Decision:** D40 in `docs/build/decisions.md`
- **Ships:** web only, through Vercel. No new App Store or Play build.
- **Builds on:** slice 5 (`2026-09-04-slice-5-push-ios-design.md`), Android update 1 (D35), the trial reminders (2026-10-25) and the wear log (0036).

## Why

From Nov 2 to Dec 1, 72% of app users were active on only one day and the median session was 24 seconds. Next-day return (about 28 to 30%) is at the app median, so the job is to give people a reason to come back, not to fix a broken funnel. The wear log ("What are you wearing?") is the habit loop that already exists in the app. Until now nothing reminded anyone it was there.

## What already exists (unchanged)

| Campaign | When | Cap |
|---|---|---|
| `scan_followup` | daily 10:00 Pacific, the day after a matched scan | one push a user a day |
| `trial_day1/5/7` | same daily cron | exempt (the pricing page promises day 5) |

Senders (`lib/apns.ts`, `lib/fcm.ts`), `push_tokens`, `push_sends` (with `opened_at`) and the tap handler in `components/native-auth-bridge.tsx` are reused as-is.

## The four new campaigns

### 1. `checkin`: morning "What are you wearing?"
- **Who:** `push_prefs.checkin = true` (opt-in, off by default), at least one Owned bottle, nothing logged yet today (their local day).
- **When:** first hourly run at or after 08:00 local, until 11:00 local. Never twice inside 20 hours.
- **Back-off:** after 4 check-ins in a row with no wear logged since, only Mon, Wed and Fri. One log resets it.
- **Copy** (one per day, rotated by a hash of user + day):
  - Streak alive (logged yesterday, streak ≥ 2): "Day {n+1} is one tap away" / "What are you wearing today?"
  - Otherwise, alternating:
    - "What are you wearing today?" / "Tap to log it. Takes a second."
    - "{Bottle} again, or switching it up?" / "Log today's pick." (a bottle from their Owned shelf)
- **Tap:** `/` (the picker is the first block on the signed-in home).
- **Cap:** a reminder the person turned on themselves, so like the trial pushes it sits outside the one-a-day cap, both ways.

### 2. `day1_match`: the first match
- **Who:** signed up 20 to 60 hours ago, has at least one shelf item, has not opened the app on any local day after signup day.
- **When:** the local day after signup day, 18:00 to 21:00 local.
- **Pick:** the newest shelf item is the seed; `find_similar_fragrances(seed, 12)`, first result not on the shelf.
- **Copy:** title "One for you"; body "Since you own Aventus, you'd probably like Layton by Parfums de Marly." ("Since Aventus is on your wishlist" / "Since you've tried Aventus" by status.)
- **Tap:** `/fragrance/{pick}`.
- **Once per user, ever.**

### 3. `weekly_recap`: Sunday "your week in scent"
- **Who:** `push_prefs.recap` (on by default) and wear logs on at least 2 days of the last 7 local days.
- **When:** Sunday 18:00 to 21:00 local.
- **Copy:** title "Your week in scent"; body "You wore 3 bottles this week. Most reached for: Le Male." One bottle: "You wore Le Male 4 days this week."
- **Tap:** `/account/history?recap=week`, which shows a "This week" block at the top: days logged, bottles worn, most reached for, and one pick for next week from the home feed's recommendations.

### 4. `winback`: the new seasonal list
- **Who:** `push_prefs.picks` (on by default), inactive 7+ days.
- **When:** 12:00 to 15:00 local. At most 2 per lapse, at least 6 days apart (so about day 7 and day 14). Coming back resets it.
- **Copy:** title "{Season} picks just updated"; body "2 of them are on your wishlist. See what made the list." or, with no overlap, "See what made the list this time."
- **Tap:** `/` (Seasonal Suggestions sits on home).

Not built: wishlist price-drop alerts. `fragrance_prices` holds model estimates, not live prices, so a "drop" would be invented. Revisit with the Escentual Awin feed.

## Rules across campaigns

- **Cap:** one capped push per user inside 20 hours. Capped campaigns: `scan_followup`, `day1_match`, `weekly_recap`, `winback`. Exempt: `trial_*`, `checkin`. The scan follow-up's existing 24-hour lookback now ignores exempt campaigns too, so a morning check-in never blocks it.
- **Priority within one hourly run:** `day1_match`, then `weekly_recap`, then `winback`, then `checkin`. The scan follow-up and the trial pushes keep their daily 10:00 Pacific slot.
- **Time zone:** the app reports `Intl.DateTimeFormat().resolvedOptions().timeZone` on launch and resume (`users.timezone`). A user without one falls back to `America/Los_Angeles`.
- **Activity:** the same heartbeat stamps `users.last_active_at`, throttled to once every 30 minutes per device. Before a user's first heartbeat, the newest `push_tokens.last_seen` stands in for it.
- **Idempotent:** every rule reads `push_sends`, so a re-run, a late run or a missed hour sends nothing twice. Each window is 3 hours wide, so a late or missed run costs nothing.

## Settings (Apple 4.5.4)

`users.push_prefs` jsonb, missing keys mean the default:

| Key | Default | Account label | Campaigns | Android channel |
|---|---|---|---|---|
| `checkin` | off | Morning check-in | `checkin` | `spritz_checkin` |
| `recap` | on | Weekly recap | `weekly_recap` | `spritz_recap` |
| `picks` | on | Picks for you | `scan_followup`, `day1_match`, `winback` | `spritz_followups` (existing id, renamed "Picks for you") |
| `account` | on | Trial and account | `trial_*` | `spritz_account` |

The Account page keeps the existing master switch (it registers or disables the device) and shows the four rows under it while it's on. Android channels are created from JS (`PushNotifications.createChannel`) on every launch, so Android's own per-channel settings match the rows.

## Permission asks

1. **Existing:** the post-scan primer.
2. **New, the check-in offer:** under "You're wearing X" after a log, when `checkin` is off: "Want a nudge tomorrow morning? One notification at 8am, only on days you haven't logged." Yes turns on `checkin` and asks for OS permission if it's never been asked. Not now hides it; after 2 dismissals it stops.
3. **New, after a shelf add:** a bottom sheet, only when OS permission has never been asked and the "How did you hear about Spritz?" question is already answered (so the two sheets never stack), and not on `/welcome`: "Want picks based on your shelf? We'll send the odd one that fits what you own. Never more than one a day." Capped at 2 dismissals.

## Scheduling

New route `GET /api/cron/push-hourly`, called by Vercel Cron exactly like the existing daily route. `vercel.json` lists it 24 times, one entry per hour of the day (`7 H * * *`; Vercel allows several entries on one path). Each entry runs once a day, which the Hobby plan allows (up to 100 cron entries per project), and together they make an hourly job. Vercel sends `CRON_SECRET` itself, so there's nothing to configure anywhere else. On Hobby a run can land anywhere inside its hour, which the 3-hour windows absorb.

(The first draft used a GitHub Actions workflow with repo secrets. Josh preferred to keep everything on Vercel, like the existing cron, so that was dropped before release.)

## Measurement

- `push_sends` rows per campaign; `opened_at` stamped on tap (existing).
- New PostHog event `push_opened {campaign}` from the tap handler. The campaign rides in the payload data for both APNs and FCM.
- **Read after 4 weeks:** opens per send by campaign. For `day1_match`, also next-day return for new users who got it against new users with push who weren't eligible. This is not a holdout. Volume (about 200 new users a month) is too small for one.

## Data changes (migration 0048)

- `users.timezone text`, `users.last_active_at timestamptz`, `users.push_prefs jsonb not null default '{}'`
- index `push_sends (user_id, campaign, sent_at desc)`

## Out of scope

Rich images in notifications (iOS needs a Notification Service Extension, which means a native build), a user-picked check-in time, price-drop alerts.

## Acceptance

1. A Pacific user with check-in on and nothing logged gets one check-in at the 08:07 run and none at 09:07. Someone who logged at 07:50 gets none that day.
2. A user who signed up yesterday with one Owned bottle and no return gets `day1_match` at 18:07 local, once.
3. Sunday 18:07: two-plus logged days → recap; the tap opens history with the This week block.
4. A user inactive 8 days gets `winback`; another at day 14; none at day 21.
5. Turning a row off in Account stops that campaign at the next run. Turning the master switch off stops all of them.
6. Two runs in the same hour send nothing new.
7. Android: the notification lands in the matching channel; Settings > Notifications shows four Spritz channels.

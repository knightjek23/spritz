# Asking for gender, and suggestions by gender: design

Date: 2026-12-11. Status: approved by Josh 2026-12-11 as written (all seven recommendations in section 2). Code built 2026-12-11 in the working tree on `main`, not committed; migration 0054 not yet run.
Decision D46, migration 0054.

## 1. What it is

Three pieces, built in this order:

1. **New accounts** are asked Male / Female / Other right after sign-up.
2. **Current users** are asked the same question once, in a sheet, the next time they open Spritz.
3. **Suggestions** start using the answer. Male sees masculine and unisex bottles, Female sees feminine and unisex.

The answer is stored on the account, can be changed or cleared in Account, and is deleted with the account.

## 2. Decisions to confirm

Seven calls, each with a recommendation.

**A. Where new users are asked. Recommended: the first step of `/welcome`, not inside the sign-up form.**
Sign-up is Clerk's form. Someone who signs up with Google or Apple never sees a form at all, and the native apps use their own sign-in buttons. Every new account, on every route, lands on `/welcome` next, so one step there covers all of them. The step comes before "What do you already love?".

**B. The options. Recommended: Male, Female, Other, plus "Prefer not to say".**
The three you asked for, as three large buttons, and a quieter "Prefer not to say" text button under them. Nothing is pre-selected and the question can't block sign-up. A required gender question with no way past it loses sign-ups and reads badly in app review.
"Prefer not to say" stores no gender. It does record that we asked, so the question never comes back.

**C. The wording. Recommended: say why we ask, in one line.**
- Heading: "One quick question"
- Question: "What's your gender?"
- Under it: "We use it to pick which fragrances to suggest. You can change it any time in Account."

**D. The one-time prompt for current users. Recommended: a bottom sheet on the next app open, dismissible, never stacked.**
- Shows once to any signed-in account that has not been asked. "Asked" is saved on the account, so it is once per person, not once per device.
- Same question, same four choices. Closing the sheet counts as "Prefer not to say": it does not come back.
- It waits its turn. If the Pro sheet, the push prompt or the "How did you hear about Spritz?" sheet has shown in this session, the gender sheet waits for the next session. It never opens on `/scan`, sign-in, sign-up, `/welcome` or pricing.

**E. What Other and "Prefer not to say" see. Recommended: exactly what everyone sees today.**
Both Men and Women lists with the toggle, Men first. Nothing is hidden from anyone: Male and Female change which side opens first and what the new suggestions row holds, and the toggle still reaches the other side.

**F. How suggestions use it. Recommended: two steps.**
- **Step 1, with this build:** the Men / Women toggles on Seasonal suggestions, Top scents, Save money and the View all lists open on the user's side. Female opens on Women. On Library, "Top scents for women" moves above "Top scents for men" for Female. This is free, since those lists already mix unisex in.
- **Step 2, its own short spec once answers are coming in:** a "Suggested for you" row built on gender, and whether "Try next" on Home should filter by gender. My starting position is that Try next should not filter: it is built from what the person owns, and someone who owns a bottle marketed to another gender should still see what is close to it. I'd rather show you real answer counts before we decide.

**G. Where the answer is kept. Recommended: the `users` table, plus PostHog as a person property.**
- **`users` table:** the source of truth, read by the server to build suggestions.
- **PostHog:** lets you split retention, scans and purchases by gender. It also means the answer goes to PostHog, which the privacy policy already names as a processor. If you would rather keep it out of analytics, say so and it stays in Supabase only.
- **Not used for ads, not sold, not shared with retailers.**

## 3. What Josh has to update outside the code

Collecting gender changes three disclosures. I'm not a lawyer, so treat these as the list to check.

- **Privacy policy:** a new paragraph under "What we collect". I'll write it with the build: what is asked, that it is optional, what it is used for, and that it is deleted with the account.
- **Google Play Data safety form:** Google's own list places gender identity under Personal info > Other info. Declare it as collected, optional, for app functionality and personalization (and analytics if G goes to PostHog).
- **Apple App Privacy label:** Apple's "Sensitive Info" type names race, sexual orientation, disability and similar, and does not name gender. My reading is that gender goes under "Other Data Types", linked to the user. That is my inference from Apple's published definitions, so check it against the form when you fill it in.
- **California:** gender is a "characteristic of a protected classification" category under the CCPA, which the policy's list of categories should name. It is not in the "sensitive personal information" list. Worth a line in your next pass with whoever reviews the legal docs.

## 4. Screens

**`/welcome`, new first step.** Eyebrow "Welcome to Spritz". Heading and question as in C. Three full-width buttons, 56px tall, paper with a hairline, stacked with 12px between: Male, Female, Other. Tapping one saves and moves straight on to "What do you already love?" (no separate Continue). "Prefer not to say" as a text button under them.

**The sheet for current users.** Slides up from the bottom over a dimmed page, like the push prompt. Same heading, question, line and four choices, plus a close button top right. After a choice it closes with a short confirmation toast: "Saved. Change it any time in Account."

**Account.** A new row, "Suggestions for", showing Male, Female, Other or Not set, with Change. Change opens the same four choices plus the current one marked.

**If saving fails.** The choice stays selected, with "Couldn't save. Try again" under the buttons. On `/welcome`, "Prefer not to say" still lets the person through.

## 5. How it is built

- **Migration 0054:** two columns on `users`. `gender` (male, female, other, or empty) and `gender_asked_at` (when we asked, whatever the answer).
- **Route:** `GET` and `POST /api/account/gender`, signed-in only.
- **Server:** `lib/user-gender.ts` reads the answer for the Home and Library pages and maps it to a list side (male to Men, female to Women, otherwise none).
- **Components:** one `GenderQuestion` used by `/welcome`, the sheet and Account; `GenderPrompt` for the sheet, mounted in the layout next to the Pro sheet.
- **Edits:** a first step in `app/welcome/page.tsx`; an opening side on `GenderToggle` and `ListGrid`; the order of the two Top scents rows on Library; a row on the Account page; the privacy page paragraph.
- **Analytics:** `gender_prompt_shown {where}` and `gender_answered {where, answer}`, where `where` is welcome, sheet or account. If G is yes, the person property `gender`.
- **Native apps:** no build needed. The shells load the live site.

## 6. What Josh does after the build

1. `npm run db:migrate` (0054) before the push.
2. Commit and push.
3. Update the Play Data safety form and the Apple privacy label (section 3).

## 7. Not in this version

A free-text field for Other, pronouns, age or birthday, the "Suggested for you" row and any change to Try next (both in step 2 of F).

## 8. As built

Where the code differs from the draft, or settles something the draft left open:

- **The sheet's timing:** it opens 3 seconds after a signed-in page loads, so the launch screen has cleared.
- **"Not stacked", exactly:** the sheet does not open over another sheet, and not in a session where the Pro sheet has already shown. The other direction is not blocked: the Pro sheet can still appear later in a session where the gender sheet showed, because holding it back would change the paywall test's numbers.
- **Closing the sheet** is recorded as asked on the device straight away, and on the account when the save lands. If that save fails, a second device could ask once more.
- **A failed lookup shows nothing.** The sheet opens only when the server says the account has not been asked. Until migration 0054 is applied the lookup fails, so no one sees the sheet and `/welcome` skips the step.
- **Account:** the row is titled "Suggestions for" in a "Suggestions" group above Notifications. "Prefer not to say" there clears a saved answer.
- **Lists:** Male opens the toggles on Men (the same as before), Female on Women. The View all pages follow the side that was showing on the row; opened directly, they follow the account.
- **PostHog:** the answer is set as the person property `gender` with the `gender_answered` event, and cleared when the person picks "Prefer not to say".
- **Privacy policy:** new paragraph "Your gender, if you tell us" under "What we collect". "Last updated" moved to December 11, 2026.

# Spritz Native Launch — Decision Log

Every Tier 1 and Tier 2 decision, with the options considered, the choice, who made it, and why. This is what lets a decision be reversed later and what lets a future session understand why the code looks the way it does.

**Format:** `## D<n> — <title>` then Date, Slice, Tier, Options, Choice, Decided by, Why.

---

## D1 — What going native is for

- **Date:** 2026-08-29
- **Slice:** Map
- **Tier:** 1
- **Options:** (a) Retention via push notifications. (b) Distribution and discoverability via store search. (c) Monetization via native IAP.
- **Choice:** (a) Retention via push.
- **Decided by:** Josh
- **Why:** Push is the capability the PWA cannot have and the strongest Guideline 4.2 defense, so the launch goal and the review defense are the same piece of work. Monetization was the weaker case: Apple takes 15% against Stripe's ~3%, so native IAP only wins if native conversion beats web by more than the fee gap.
- **Consequence:** Push is slice 5, ahead of purchases. Success metrics are retention-shaped, not revenue-shaped.

## D2 — Google Play account type

- **Date:** 2026-08-29
- **Slice:** Map / Slice 1
- **Tier:** 1
- **Options:** (a) Personal account, $25, subject to the 12-tester / 14-day continuous closed test before production. (b) Organization account, exempt from closed testing but requires a D-U-N-S number that can take up to 30 days.
- **Choice:** (a) Personal, with the tester clock started as early as possible.
- **Decided by:** Josh
- **Why:** Josh does not hold a D-U-N-S number. Requesting one takes up to 30 days, which is longer than the 14-day tester clock it would avoid. The clock also runs in parallel with development at no cost.
- **Consequence:** Slice 3 exists and must run as early as slice 2 allows. Android lands 4 to 6 weeks out rather than 2 to 3.

## D3 — Native shell architecture

- **Date:** 2026-08-29
- **Slice:** Map
- **Tier:** 1
- **Options:** (a) Capacitor `server.url` loading the live site, plus a strong native plugin layer. (b) Bundle the web app locally as static assets. (c) Hybrid: bundled native chrome wrapping remote content webviews.
- **Choice:** (a) Remote load plus a strong native layer.
- **Decided by:** Josh
- **Why:** Fastest path with one codebase, and front-end changes keep deploying through Vercel. Option (b) is a real rebuild because Spritz depends on ISR, server components and API routes, and it would put every front-end change behind an app update. The 4.2 risk is accepted knowingly and mitigated by the native layer.
- **Known tension:** Capacitor's own documentation states `server.url` is "not intended for use in production," and Apple's 4.2.2 names "repackaged website" explicitly. This is the highest-severity risk on the launch.
- **Reversal plan:** If Apple rejects under 4.2, resubmit leading with the native features. If a second rejection lands, move to option (c).

## D4 — External link-out payments are out of scope

- **Date:** 2026-08-29
- **Slice:** Map
- **Tier:** 1
- **Options:** (a) Ship RevenueCat IAP only. (b) Also ship a US link-out to web Stripe checkout, currently at 0% Apple commission post-Epic.
- **Choice:** (a) IAP only.
- **Decided by:** Claude, recommended and approved with the map
- **Why:** The US 0% commission is real today but legally unstable. Apple filed proposed commission rates on Aug 13 2026 and the Supreme Court hears the contempt appeal in the term beginning October 2026. Building a payment path whose economics may be reset within months, for the US only, is not worth the 3.1.1 exposure on a first submission.
- **Revisit:** After the district court sets a rate and the Supreme Court rules.

## D5 — Store app name

- **Date:** 2026-08-29
- **Slice:** 1
- **Tier:** 1
- **Options:** (a) "Spritz: Fragrance Scanner" (25 chars). (b) "Spritz: Fragrance Guide" (23 chars). (c) "Spritz: Scan Any Fragrance" (26 chars).
- **Choice:** (b) **Spritz: Fragrance Guide**. Subtitle decided separately, see D7.
- **Decided by:** Josh
- **Why:** Matches the PRD's encyclopedia positioning rather than reducing the product to its input method, and ages better if scan stops being the headline feature. Accepts weaker search intent than "scanner" in exchange for positioning consistency.
- **Note:** "Spritz" alone is unavailable. At least four apps use it on the US App Store, including Spritz: Cocktail Recipes, Spritz App, and Spritz: Clean & Succeed. The prefix-plus-descriptor form is required, not optional.
- **Consequence:** Subtitle carries the scan promise. Keywords field (slice 9) must pick up "scanner", "cologne", "perfume", "notes" since the name no longer does.

## D6 — Apple enrollment type

- **Date:** 2026-08-29
- **Slice:** 1
- **Tier:** 1
- **Options:** (a) Individual enrollment now, accepting that the public developer name is Josh's legal name permanently. (b) Organization enrollment, requiring a legal entity plus a D-U-N-S number (up to 30 days), displaying "Spritz" as the developer name. (c) Check for an existing entity or D-U-N-S first.
- **Choice:** (a) **Individual.**
- **Decided by:** Josh
- **Why:** Speed. Individual enrollment approves in roughly 24 to 48 hours against up to 30 days for a D-U-N-S, and the developer name line under the app title is close to invisible to real users.
- **Known cost, accepted:** Apple sets the developer name once, when the first app record is created, and does not allow editing it afterward. Individual enrollments must use the legal name. Converting to Organization later does not reliably change it. This is effectively permanent. Source: https://developer.apple.com/help/app-store-connect/create-an-app-record/set-your-developer-name
- **Consequence:** The Google Play developer name is a separate field with its own rules, so slice 1 sets it deliberately rather than by default.

## D7 — App Store subtitle

- **Date:** 2026-08-29
- **Slice:** 1 (used again in slice 9)
- **Tier:** 1
- **Options:** (a) "Every fragrance, broken down." (29 chars). (b) "Scan any cologne or perfume" (27). (c) "Scan a bottle. Know the notes." (30).
- **Choice:** (a) **"Every fragrance, broken down."**
- **Decided by:** Josh
- **Why:** It is already the homepage tagline, so the store listing and the site say the same thing in the same voice. Josh flagged the earlier draft as not reading naturally, which it did not, because it was written for the doc rather than lifted from the product.
- **Hard constraint found:** the App Store subtitle field caps at **30 characters**. The original draft, "Scan a bottle, know everything.", is 31 and would have been rejected at entry.
- **Consequence:** the subtitle carries no scan keyword, so slice 9's keyword field must carry "scan", "scanner", "cologne", "perfume" and "notes", and the first screenshot has to show the scan action since no text above the fold mentions it.

## D8 — App Store promotional text

- **Date:** 2026-09-01
- **Slice:** 9 (written early, since this field is editable without a version submission)
- **Tier:** 1
- **Options:** (a) "The moment" — opens inside the user's situation. (b) "The catalog" — leads with 10,000 fragrances. (c) "The launch note" — uses the field for launch news.
- **Choice:** (a) **"You're holding a bottle and you want to know what's in it. Scan the label. Notes, perfumer, house history, and how it actually wears, without opening five tabs."** (160 / 170)
- **Decided by:** Josh
- **Why:** Opens in the situation from the PRD's JTBD instead of describing the app, so the reader recognizes themselves before Spritz is mentioned. "Without opening five tabs" is the problem statement's actual pain, stated in the user's words.
- **Field properties that shaped it:** promotional text is 170 characters, sits above the description, is **editable without submitting a new app version**, and is **not indexed for App Store search** (Apple states it does not affect ranking and should not hold keywords). So it carries no ASO load and can be rewritten freely, which is why it was safe to settle before the positioning question in Q6.
- **Revisit:** swap for real news once there is any (new features, catalog milestones, seasonal hooks). That is what the field is for.

## D9 — Store positioning: encyclopedia leads, dupes as a Pro feature

- **Date:** 2026-09-01
- **Slice:** 9
- **Tier:** 1
- **Context:** PRD non-goal #1 says Spritz is not a dupe-finder and that price-delta framing is removed entirely. The live app contradicts this in three places: the home subhead ("which cheaper bottles smell almost the same"), a "Known dupes" section on the detail page, and the Pro pitch ("AI-generated dupes for any fragrance, on demand"). Raised as Q6 after it surfaced in the screenshots, the app preview footage, and the description draft.
- **Options:** (a) Encyclopedia leads, dupes described honestly as one Pro unlock. (b) Encyclopedia only, never mention dupes, change the app's own copy to match. (c) Dupes lead, encyclopedia supports.
- **Choice:** (a) **Encyclopedia leads, dupes named as a Pro feature.**
- **Decided by:** Josh
- **Why:** Describes what is actually shipping. Consistent with the name and subtitle already chosen (D5, D7), keeps the strategic bet the PRD argues for, and avoids the odd gap of charging for a feature the store page refuses to mention. Rejected (c) because dupe-finding is a crowded commodity category and both the name and subtitle point the other way, so the page would read inconsistently.
- **Consequence:** PRD non-goal #1 needs softening rather than deleting. Dupes are a Pro feature, not a headline, and never the first three lines of anything. Similar fragrances stay collapsed on the detail page.
- **Apple metadata constraints that bind regardless:** no trademarked terms you do not own, so no "smells like <brand>" anywhere in the listing. No data sources named, which also settles Q7 for the listing (though not for the app's own UI, still open).

## D10 — App Store keywords

- **Date:** 2026-09-01
- **Slice:** 9
- **Tier:** 1
- **Options:** (a) Balanced, 89 bytes. (b) Mainstream reach, swapping perfumer/niche/parfum for finder/bottle/tracker. (c) Enthusiast depth, adding sillage/longevity/accord.
- **Choice:** (a) **`scan,scanner,perfume,cologne,notes,dupe,collection,scent,perfumer,niche,identifier,parfum`** (89 / 100 bytes)
- **Decided by:** Josh
- **Why:** Covers the high-intent phrases (perfume scanner, cologne scanner, fragrance notes, perfume collection, fragrance dupe) while keeping perfumer, niche and parfum for the enthusiast audience the PRD's primary persona actually belongs to. Rejected (b) for competing with larger apps on broad terms while abandoning searches Spritz would rank first on; rejected (c) for ranking on longevity and sillage, which the app shows as "Not measured."
- **Mechanic that shaped it:** Apple forms phrases by combining keyword terms with words already indexed from the name and subtitle, so `fragrance` never appears in the field despite being the core term. Excluded as already-indexed: spritz, fragrance, guide, every, broken, down.
- **Revisit:** when longevity and sillage ship, add them into the 11 spare bytes. Keyword edits require a version submission, so bundle the change with an app update.

## D11 — Support and deletion page structure

- **Date:** 2026-09-01
- **Slice:** 4 / 9
- **Tier:** 1
- **Choice:** `/support` as the App Store Support URL, `/support/delete-account` as Play's standalone deletion URL, both sharing the legal pages' prose shell. Deletion requests are made by email from the account address rather than through a form.
- **Decided by:** Claude, with Josh's instruction to build both and use `josh.knight@spritzofficial.online`
- **Why email rather than a form:** Play requires a way to *request* deletion, not an automated pipeline. A form would need an endpoint, spam handling, and identity verification, all to send an email that the account holder can send themselves. Requiring the mail to come from the account address is also stronger identity proof than an unauthenticated form field. Revisit if volume ever justifies it.
- **Open, needs Josh:** the support address is on `spritzofficial.online` while the site is `spritzofficial.app`. Deliberate, or a typo? A support address that bounces is an App Review rejection cause, since review emails it.

## D11 — App Store category

- **Date:** 2026-09-01
- **Slice:** 9
- **Tier:** 1
- **Options:** (a) Reference primary, Lifestyle secondary. (b) Lifestyle primary, Reference secondary.
- **Choice:** (a) **Reference primary, Lifestyle secondary.**
- **Decided by:** Josh
- **Why:** Grounded in what comparable apps actually do rather than intuition. **Parfumo** — a perfume encyclopedia with 231,000 fragrances, collection tracking, notes, similar scents and photo/barcode search, which is the closest functional analogue Spritz has — is categorized **Reference**. **PERFUMIST**, a taste-profile recommendation engine, is **Lifestyle**. The split falls exactly along D9's encyclopedia-vs-discovery line, and Spritz chose encyclopedia.
- **Second reason:** category is indexed by App Store search, and Apple now also generates LLM-based app tags from submitted metadata. Reference makes the name, subtitle, description, keywords and category all tell one story instead of pulling apart.
- **Third reason:** Lifestyle is among the largest categories on the store, so charting there is not realistic. Reference is small enough that a well-made app can place.
- **Note:** Google Play's taxonomy is different and includes a `Beauty` category with no Apple equivalent. Decide Play's separately rather than copying this.

## D12 — Slice 2 platform order: iOS first

- **Date:** 2026-09-01
- **Slice:** 2
- **Tier:** 1
- **Context:** Slice 2 splits across two machines. iOS needs the Mac and Xcode 26; Android builds on the Windows box Josh works from daily. The build map treated slice 2 as a single unit, which hid this.
- **Options:** (a) Android first on Windows, starting slice 3's 14-day tester clock days earlier. (b) iOS first on the Mac. (c) Both platforms added in one pass.
- **Choice:** (b) **iOS first.**
- **Decided by:** Josh (against the recommendation, which was Android first)
- **Recommendation and its reasoning, recorded for the record:** Android first would start the closed-test clock sooner, and that clock is the longest uncompressible wait in the launch (14 days continuous + up to 7 days production review). Every day it is not running adds a day to the Android date.
- **Why (b) is defensible anyway:** Apple-first has been the plan since the July runbook and is what D2 assumed. Apple is the harder review, and a Guideline 4.2 rejection is the highest-severity risk on the launch, so finding it early has real value.
- **Mitigation, agreed:** register the Play Console account NOW in parallel. It carries its own identity and payment verification wait of up to 5 days, is slice 1 work rather than slice 2, and doing it during the iOS build means the tester clock can start the moment an Android build exists instead of 5 days later.
## D12 — (unlogged)

- **Status:** referenced as part of "D1 through D12" in the 2026-09-02 session handoff, but never written into this file. The handoff's own list of locked decisions maps cleanly onto D1 through D11 plus "iOS before Android," which is the likely candidate. Number reserved rather than reused so nothing already referencing D12 shifts.
- **Action:** Josh to confirm what D12 was, then fill this in.

## D13 — iOS safe areas: full-bleed with token'd insets

- **Date:** 2026-09-03
- **Slice:** 2 (also settles part of slice 8)
- **Tier:** 1
- **Context:** The app had no `env(safe-area-inset-*)` anywhere and set no `viewport-fit`. On a notched iPhone the floating bottom-nav pill sat under the home indicator.
- **Options:** (a) `viewportFit: "cover"` plus `env()` insets on every fixed element. (b) Leave `viewport-fit` unset and let WKWebView lay the page out inside the safe area. (c) Cover, but patch only the bottom nav.
- **Choice:** (a) **Full-bleed with `env()` insets.**
- **Decided by:** Josh
- **Why:** (b) needs no CSS at all but paints theme-colored bands above and below the content on notched devices, which is exactly what a wrapped website looks like and exactly the impression Guideline 4.2 punishes. Given D3 already accepts a remote-load shell, the app cannot also afford to *look* like one. (c) fixes the reported bug with the smallest diff but leaves the top nav under the status bar and the `/scan` camera tray unresolved, both of which return in slice 8.
- **Implementation shape:** insets are exposed as `--safe-top/bottom/left/right` in `globals.css` with `0px` fallbacks, plus `--nav-pill-offset` and `--nav-clearance` for the floating pill's geometry. Fixed elements use the tokens, never a raw `env()` and never a hardcoded offset, so there is one place to look when something sits wrong on a device.
- **Consequence:** `--nav-clearance` resolves to exactly 112px when the inset is zero, which is what the old flat `pb-28` was, so the web layout is unchanged. Slice 8's "safe areas correct on notched devices" criterion is now largely met ahead of time; what remains there is the status-bar *style* and the launch flash.

## D14 — Google OAuth in the native shell: system browser plus deep link

- **Date:** 2026-09-03
- **Slice:** 2
- **Tier:** 1
- **Context:** Google refuses OAuth inside embedded webviews (`disallowed_useragent`), so Clerk's `<SignIn />` Google button dead-ends in the shell. Cookies do not cross between Safari and WKWebView, so the session also has to be handed back explicitly.
- **Options:** (a) System browser via `@capacitor/browser`, session handed back on a custom URL scheme as a Clerk sign-in token exchanged with the `ticket` strategy. (b) Native Google Sign-In SDK returning an idToken for Clerk to exchange. (c) Hide Google inside the app, offer email and Apple only.
- **Choice:** (a) **System browser plus deep link.**
- **Decided by:** Josh
- **Why:** Both halves exist in the pinned SDK (`@clerk/backend` `signInTokens.createSignInToken`, `@clerk/types` `TicketStrategy`), it uses first-party Capacitor plugins only, and Apple rides the same round trip. (b) adds a native dependency, a GoogleService plist, an iOS client ID and a second separate path for Apple, plus another SDK for the privacy label. (c) locks out every user who signed up through Google, since those Clerk accounts have no password.
- **Shape:** `/native-auth/start` (nonce cookie) → `/native-auth/go` (Clerk redirect) → `/native-auth/callback` (both force URLs on complete) → `/native-auth/complete` (60-second single-use token, 302 to `app.spritzofficial://sso-callback`) → `NativeAuthBridge` (nonce check, ticket exchange). Full design: `docs/superpowers/specs/2026-09-03-slice-2.2-native-oauth-design.md`.
- **Accepted residual risk:** `@capacitor/browser` is `SFSafariViewController`, so the callback goes through the OS URL router rather than being delivered privately as `ASWebAuthenticationSession` would. Mitigated by the nonce and the 60-second token. Closing it fully is a plugin swap, not a protocol change.

## D15 — Sign in with Apple: browser path now, native sheet later

- **Date:** 2026-09-03
- **Slice:** 2
- **Tier:** 1
- **Context:** Guideline 4.8 requires Sign in with Apple wherever Google is offered.
- **Options:** (a) Native `ASAuthorizationController` sheet via a Capacitor plugin, Clerk exchanging the identity token. (b) The same browser round trip as Google with `oauth_apple`. (c) Upgrade Clerk first, then (a).
- **First choice, then reversed:** Josh picked (a) on the recommendation. Checking the installed `@clerk/types` 4.26.0 showed `signIn.create` accepts oauth, ticket, google_one_tap, password, passkey and code strategies and nothing for an Apple identity token. Clerk ships native Apple token exchange only through its Expo hook (November 2025) and does not document the underlying strategy for other SDKs. Building (a) would mean calling an undocumented API from a 2024 SDK.
- **Choice:** (b) **Browser path now**, native sheet logged as a revisit.
- **Decided by:** Josh, on the corrected recommendation
- **Why:** Works today on what is installed, about twenty lines on top of D14, and still satisfies 4.8: the requirement is that an equivalent privacy-preserving option is offered, not that it use the native sheet. (c) puts a major-version auth upgrade inside slice 2, touching sign-in, middleware, webhooks and the account-deletion route verified two days ago; it deserves its own slice.
- **UI consequence:** Apple is listed first and styled identically to Google, per Apple's HIG on button prominence.
- **Revisit:** when Clerk is upgraded. Pre-req that still needs Josh: Apple must be enabled as a social connection in the Clerk dashboard with a Services ID and key, which the web flow needs regardless.

## D16 — App icon and launch screen

- **Date:** 2026-09-03
- **Slice:** 2 (pre-satisfies part of slice 8)
- **Tier:** 1
- **Icon options:** (a) `public/icon-512.png`, the S with the brass dot. (b) `public/icon-maskable-512.png`, plain S. (c) `brand/spritz-pfp-monogram.png`, lowercase serif s.
- **Icon choice:** (a) **S with brass dot**, rendered at 1024 on an opaque emerald field (Apple rejects alpha in the store icon).
- **Splash options:** (a) Cream `#F4EFE6` field with the serif wordmark centered. (b) Emerald field with the S mark.
- **Splash choice:** (a) **Cream with wordmark.**
- **Decided by:** Josh
- **Why:** The icon is what home-screen PWA users already have, so the native app and the web shortcut read as one product; the brass dot is the only detail separating it from every other green-square-white-letter icon. The splash matches the cream the app paints behind every page, so launch screen to first page is one continuous color, which is most of what slice 8 means by "no white flash." Emerald would hard-cut to cream a second later.
- **Also done in passing:** the storyboard background was `systemBackgroundColor`, which is white in light mode and black in dark mode, and flashes for a frame against the cream image either way. Now a fixed cream. `capacitor.config.ts` gains `backgroundColor: "#F4EFE6"` for the webview itself, for the same reason.

## D17 — Camera purpose string

- **Date:** 2026-09-03
- **Slice:** 2
- **Tier:** 1
- **Options:** (a) "Spritz uses the camera to scan fragrance bottles and identify them." (b) "Spritz needs camera access so you can scan a bottle's label to look it up." (c) "Scan a bottle to identify it and see its notes, perfumer, and how it wears."
- **Choice:** (a).
- **Decided by:** Josh
- **Why:** Feature plus benefit in one sentence, agreeing with the in-app primer the user has just read. (b) reads as a demand; (c) sells the feature without explaining the permission.
- **Why it matters now, not in slice 6:** the shell's camera is still `getUserMedia` inside WKWebView, which hard-crashes the app if `NSCameraUsageDescription` is absent. Slice 6's native camera will reuse the same string.

## D18 — iPhone orientation: portrait only

- **Date:** 2026-09-03
- **Slice:** 2
- **Tier:** 2
- **Choice:** `UISupportedInterfaceOrientations` trimmed to portrait on iPhone. iPad list left as generated.
- **Decided by:** Claude
- **Why:** Capacitor's template allows landscape by default; that was never a product choice. `public/manifest.webmanifest` already declares `"orientation": "portrait"` for the PWA, the whole app is laid out at `max-w-md`, and the `/scan` camera takeover assumes a portrait frame. Locking the shell to portrait makes the native app match the web app's existing decision rather than expanding it. Reversible in one line if iPad or landscape ever becomes a goal.

## D19 — Push sending: direct to APNs from Vercel

- **Date:** 2026-09-04
- **Slice:** 5
- **Tier:** 1
- **Options:** (a) Vercel route to APNs over HTTP/2 with a token-signed JWT, `@capacitor/push-notifications` as the only client dependency. (b) OneSignal or Firebase Cloud Messaging. (c) Supabase Edge Function to APNs.
- **Choice:** (a).
- **Decided by:** Josh
- **Why:** No third-party SDK in the app, so nothing new on the App Privacy label or the Play Data Safety form; no vendor account; the send path is small. (b) is faster to a first campaign and brings a dashboard, but adds an SDK that collects device identifiers, and OneSignal reads as ad-tech to reviewers. (c) is the same design in a second runtime for one function.
- **Consequence:** `lib/apns.ts`, `lib/push-scan-followup.ts`, `push_tokens` + `push_sends` in migration 0028, one Vercel cron. Android gets an FCM sender of the same shape.

## D20 — First push campaign: scan follow-up, next day

- **Date:** 2026-09-04
- **Slice:** 5 (closes one-pager Q4)
- **Tier:** 1
- **Options:** (a) Day-after scan follow-up landing on the scanned bottle. (b) Weekly trending digest from the trends snapshot. (c) "A wishlist bottle is trending."
- **Choice:** (a).
- **Decided by:** Josh
- **Why:** Tied to something the person did, one per scan, so it reads as service rather than marketing; the primer gets an honest, specific promise at the moment of highest intent; the data already exists. (b) is the same message to everyone, which is the kind people mute. (c) fires for too few people early on. Both logged as later campaigns. The wishlist sale alert the one-pager mentioned needs price monitoring that does not exist and is out for launch.

## D21 — Primer moment: first scan result

- **Date:** 2026-09-04
- **Slice:** 5
- **Tier:** 1
- **Options:** (a) Inline card on the scan receipt at the first native match. (b) Full-screen primer on first launch after sign-in. (c) Settings toggle only.
- **Choice:** (a), with "Not now" re-offering on later scans up to three times, then never.
- **Decided by:** Josh
- **Why:** iOS grants one shot at the system prompt; the primer's job is to make sure only someone who will say yes ever sees it. The promise is concrete right after a match. (b) has the worst documented opt-in rates because the promise is abstract. (c) exists anyway as the opt-out surface on Account but cannot reach the 60% target alone.

## D22 — Primer copy

- **Date:** 2026-09-04
- **Slice:** 5
- **Tier:** 1
- **Choice:** Title "Want a follow-up on {fragrance} tomorrow?" Body "One notification, the day after each scan, with how it wears and what to compare it to." Buttons "Yes, notify me" / "Not now".
- **Decided by:** Josh
- **Why:** Names the bottle, states the frequency, describes the content; nothing to be surprised by later. Alternatives considered: a shorter forgetting-framed version ("Remember this one?") and a minimal "Turn on notifications", which is the phrase people have learned to decline.

## D23 — Follow-up frequency cap and deep link

- **Date:** 2026-09-04
- **Slice:** 5
- **Tier:** 2 (proposed in the brief, not objected to)
- **Choice:** One push per user per day, most recent match wins; nothing for scans older than 48 hours; job at 17:00 UTC (10:00 Pacific); a tap lands on `/fragrance/{id}`. Notification copy: title "{Fragrance} by {House}", body "Here's how it wears, and what to compare it to."
- **Decided by:** Claude
- **Why:** The cap is what keeps a transactional notification from becoming three a day for a heavy scanner. The 48-hour floor means a job that missed a day never sends a stale batch. The landing page is the only place the message makes sense.

## D24 — Native camera: the iOS camera sheet via @capacitor/camera

- **Date:** 2026-09-05
- **Slice:** 6
- **Tier:** 1
- **Options:** (a) Apple's camera UI through `@capacitor/camera`, keeping the branded intro screen and dropping the web viewfinder while shooting. (b) A community camera-preview plugin rendering the live camera under the webview so the existing viewfinder survives. (c) Keep `getUserMedia` and use the plugin only for the Photos picker.
- **Choice:** (a).
- **Decided by:** Josh
- **Why:** Unmistakably native to a reviewer, a still photo instead of a video frame as matcher input, first-party plugin, gallery picker included, about a day. (b) is the best-looking result but a non-first-party plugin with its own privacy manifest, transparent-webview plumbing that fights the cream background and the safe-area work, and roughly three days, for a result reviewers cannot distinguish from the web viewfinder. (c) leaves the second 4.2 pillar empty.
- **Consequence:** `lib/native-camera.ts`, `prepareFromDataUrl()` in `lib/image-prep.ts`, native branches in `components/camera-capture.tsx`, `NSPhotoLibraryUsageDescription` in Info.plist. Server and scan schema untouched. Flash and camera-switch are the sheet's own.

## D25 — Camera permission denied: gallery plus a Settings link

- **Date:** 2026-09-05
- **Slice:** 6
- **Tier:** 1
- **Options:** (a) Existing denied message with "Choose from Photos" and "Open Settings" (deep link to the app's iOS settings page). (b) Gallery only. (c) Block scanning until camera is granted.
- **Choice:** (a).
- **Decided by:** Josh
- **Why:** iOS only reverses a denied camera permission in Settings, so without the link most people never find it; the gallery keeps scanning usable for someone who said no. (c) removes a working path from a person who just declined, which is the shape of a one-star review and close to what 5.1.1 calls out. Same wording as the web path.

## D26 — Offline screen: wordmark, one line, Try again

- **Date:** 2026-09-06
- **Slice:** 8
- **Tier:** 1
- **Options:** (a) Static cream page with the wordmark, "You're offline. Spritz needs a connection to look things up." and a Try again button. (b) Same plus auto-reload when the connection returns. (c) Cache recently viewed pages and offer them offline.
- **Choice:** (a).
- **Decided by:** Josh
- **Why:** Honest about what the app is without a network. Bundled into the app through Capacitor's `server.errorPath`, so it renders with zero requests. (b) needs a backoff against reload loops on flaky signal for a small gain. (c) is a service-worker layer on a server-rendered app and a future slice, not polish.

## D27 — External links open in the in-app browser sheet

- **Date:** 2026-09-06
- **Slice:** 8
- **Tier:** 1
- **Options:** (a) `@capacitor/browser` Safari sheet over the app, Done returns to the same place. (b) Capacitor's default: hand the link to the Safari app.
- **Choice:** (a), for every `target="_blank"` link and every off-origin http(s) link, in one capturing click listener in `NativeAuthBridge`.
- **Decided by:** Josh
- **Why:** Buy is the one action that leaves the app; keeping the person inside it is what retention wants and what every shopping app does. Affiliate tracking is unaffected (it is a real Safari view). (b) is a full context switch and makes the repackaged-website impression worse.

## D28 — Status bar style

- **Date:** 2026-09-06
- **Slice:** 8
- **Tier:** 2
- **Choice:** `@capacitor/status-bar`, `Style.Light` (dark glyphs) set once per launch.
- **Decided by:** Claude
- **Why:** The canvas is cream everywhere; light glyphs would be invisible. The bar already sits over the app's own top inset from slice 2.1.

## D29 — App Store screenshots: Josh designs them in Figma from simulator captures

- **Date:** 2026-09-06
- **Slice:** 9
- **Tier:** 1
- **Options:** (a) Simulator captures at 6.9-inch, framed and captioned by Josh in Figma. (b) An HTML template on the brand tokens rendered headless. (c) Raw captures.
- **Choice:** (a).
- **Decided by:** Josh
- **Why:** The store page is the first brand touchpoint and Josh is the designer. (b) would be competent and get redone; (c) undercuts the D9 story the listing copy leans on. Caption drafts live in `store-listing-copy.md`.
- **Also:** `TARGETED_DEVICE_FAMILY` set to iPhone only, so no iPad screenshot set and no iPad review surface for a portrait, `max-w-md` app.

## D30 — Native sign-in always runs the tapped provider (shortcut removed)

- **Date:** 2026-09-08
- **Slice:** 2 (revisit)
- **Tier:** 2
- **Context:** The native sign-in handoff runs in an `SFSafariViewController`. `/native-auth/go` used to short-circuit when that browser already held a Spritz session, on the assumption it was sharing the Safari app's session. It is not: since iOS 11 the view controller has its own cookie store, so the only session it can hold is one the app itself created on an earlier sign-in. Surfaced when Sign in with Apple kept returning the Google account even after signing out of Safari and the app.
- **Options:** (a) Keep the shortcut. (b) Always run the tapped provider, signing the stale session out first.
- **Choice:** (b). Josh first chose (a) on the Safari-sharing premise; reversed the same day once the cookie isolation was established.
- **Decided by:** Josh (initial), corrected by Claude with the new fact and confirmed in the build log.
- **Why:** With isolated storage the shortcut only ever fires for a user who signed out and is signing back in, and in that case it silently hands back the old account whichever button they tap. Nobody could switch accounts. (b) costs the OAuth round trip only at sign-in, which is rare.
- **Consequence:** `native-auth-go.tsx` calls `clerk.signOut()` when it finds a session, then `authenticateWithRedirect` with the requested strategy. Already-installed builds pick this up on next launch (web page). The one-time workaround before the deploy is deleting and reinstalling the app, which wipes the sheet's storage.

## D31 — App Store monthly carries the 7-day free trial

- **Date:** 2026-09-11
- **Slice:** 7
- **Tier:** 1
- **Context:** One-pager Q3. The web offers 7 days free on monthly (not annual) via Stripe.
- **Options:** (a) Match the web: 7-day Introductory Offer on `spritz_pro_monthly` only. (b) No trial on the App Store.
- **Choice:** (a).
- **Decided by:** Josh
- **Why:** Same pricing story on both platforms, the App Store listing shows the trial, and the one-pager's conversion guardrail compares like with like. Configured on the Apple product, not in code; the pricing page reads the store's intro offer and shows whatever is configured.

## D32 — A Stripe-Pro user inside the app sees "managed on the web", nothing else

- **Date:** 2026-09-11
- **Slice:** 7
- **Tier:** 1
- **Options:** (a) Pro badge plus a line that the subscription is managed at spritzofficial.app; no portal button, no purchase offer. (b) A Manage button that opens the Stripe portal in Safari.
- **Choice:** (a).
- **Decided by:** Josh
- **Why:** Apple's multiplatform rule permits honoring a subscription bought elsewhere as long as no purchase link-out is shown; (b) is the exact surface reviewers flag under 3.1.1. Backed by a new `users.pro_source` column so a store expiration never downgrades a web subscriber.

## D33 — Restore purchases on /pricing and on Account

- **Date:** 2026-09-11
- **Slice:** 7
- **Tier:** 1
- **Options:** (a) Text link under the pricing CTA plus the same link in the Account plan card for free users. (b) Pricing page only.
- **Choice:** (a).
- **Decided by:** Josh
- **Why:** Apple requires a restore path for the non-consumable lifetime tier and looks for it on the paywall; a reinstalling user who opens Account first should not have to hunt for it.

## D34 — Google Play category: Beauty

- **Date:** 2026-09-11
- **Slice:** 3
- **Tier:** 2
- **Options:** (a) Books & Reference, the literal match for the Apple primary (D11). (b) Lifestyle, the Apple secondary. (c) Beauty.
- **Choice:** (c).
- **Decided by:** Claude, confirmed by Josh
- **Why:** Play allows one category and it feeds "similar apps" and the category charts. The two apps Spritz sits next to in a user's mind, Fragrantica Perfumes (500K+ installs) and Parfumo (100K+), are both in Beauty. Books & Reference buries a fragrance app among ebook readers; Lifestyle is too broad to help. Editable later, unlike Apple's.

## D35 — Android push: FCM HTTP v1 direct from Vercel

- **Date:** 2026-09-15
- **Slice:** 5 (Android half)
- **Tier:** 1
- **Options:** (a) Firebase Cloud Messaging called directly from the Vercel route, mirroring D19's direct-to-APNs design; Firebase project used only for Messaging. (b) A push vendor (OneSignal or similar) for both platforms.
- **Choice:** (a).
- **Decided by:** Josh
- **Why:** (b) reverses D19, adds an SDK to both apps and rows to both privacy declarations, and buys nothing a daily campaign needs. (a) adds only Firebase Messaging, which the Capacitor plugin requires on Android anyway, and one server credential. Detail that came with it: on Android 12 and older there is no notification permission, so register-on-launch would enrol people who never saw the primer; a local opt-in flag set by the primer's Yes keeps D21 (consent at the primer) true on Android. Design: `docs/superpowers/specs/2026-09-15-android-update-1-design.md`.

## D36 — Android camera denied path: instruction, no settings deep link

- **Date:** 2026-09-15
- **Slice:** 6 (Android half)
- **Tier:** 2
- **Options:** (a) A community plugin to open the app's settings page, matching iOS's `app-settings:` link (D25). (b) Keep "Choose from Photos" and show the Android settings path as text, no button.
- **Choice:** (b).
- **Decided by:** Josh
- **Why:** On Android the camera plugin hands off to the system camera app, so a denied camera is rare; a dependency for a rare path is not worth carrying. `app-settings:` is silently a no-op on Android, so the iOS button had to go either way.

## D38 — Four Pro features on the taste profile: match score, compare, layering, wear insights

- **Date:** 2026-10-26
- **Slice:** post-launch (web only, no native build)
- **Tier:** 1
- **Options:** (a) Gate what the app already does (scans, notes). (b) Keep "what is this bottle?" free and sell what is personal: a taste profile built from the shelf (owned 1.0, tried 0.5, liked +0.5, disliked −0.75 over `note_vector`) and four features on it.
- **Choice:** (b). Match score (free 3 new fragrances/week, score only; Pro unlimited with templated reasons), Compare at `/compare` (free 2 pairs/week; Pro unlimited plus both match scores), Layer it (pairs from the Owned shelf; Pro, free sees one veiled row), Wear insights on `/account/history` (Pro: cost per wear from `collection_items.price_paid_cents`, most complimented from `wear_log.compliments`, by-season family, bottles unworn 60+ days).
- **Decided by:** Josh
- **Why:** Scanning is the hook every TikTok post sells, so a cap there breaks the loop; the personal layer gets better the more someone uses the app, which is the freemium shape that converts without feeling like a take-away. Reasons are templated from notes the rows actually carry, never generated, so they are instant, free and cannot name a note that is not there. Free caps live in one table, `feature_uses`, keyed per fragrance or pair so re-opening never spends a use. Every gate fires `pro_gate_shown` / `pro_gate_cta_tapped {feature}` to PostHog so the features can be ranked by what sells Pro. Server checks `users.plan`; clients only read the 402. Migration `0038_pro_features.sql`.

## D39 — Paywall triggers, weekly re-show, and an intro-sheet vs one-screen test

- **Date:** 2026-11-09
- **Slice:** post-launch (web only, no native build)
- **Tier:** 1
- **Context:** Conversion research (project doc `claude/spritz-conversion-gameplan.md`) plus PostHog for Oct 31 to Nov 9: of 56 new native users, 32 opened a fragrance page in their first 30 minutes, 20 opened Library, 5 started a scan. The intro sheet only opened from Library or Shelf, at most twice ever.
- **Options:** (a) Leave the show rules alone. (b) Add a paywall after the first successful scan. (c) Add one after the first fragrance page, make it weekly on app open, keep the Shelf/Library show.
- **Choice:** (c). Triggers: `first_fragrance` (next navigation after the first `/fragrance/[id]` view, once), `shelf_library` (first visit, once, kept), `weekly_open` (native apps, on app open, 7+ days after any paywall, never in the first session). One paywall per session. No store price, no paywall. Then a 30-day A/B test of the current intro sheet against a one-screen paywall that takes the purchase in place, 50/50 per device.
- **Also decided:** prices stay ($4.99 / $29.99 / $89). The 7-day trial stays on Monthly only (the 2026-07-13 reasoning holds: a forgotten trial should cost $4.99, not $29.99). The one-screen paywall preselects Monthly. A "How did you hear about Spritz?" question goes on `/welcome`, with a fallback after the first shelf add. The "What held you back?" dismiss survey was dropped.
- **Decided by:** Josh
- **Why:** The paywall should sit where new users actually go, and scan reaches too few of them to carry it. The weekly show replaces the earlier "two shows ever" rule, which was chosen to limit complaints; Josh accepts that trade for more paywall views.
- **Test design:** the arm is drawn in the browser and stored in localStorage (`spritz:paywall:v1`), not a PostHog feature flag, because the app uses `person_profiles: 'identified_only'` and a flag could switch arms at sign-in. `NEXT_PUBLIC_PAYWALL_TEST`: `on` runs the test, `intro_sheet` or `one_screen` sends everyone to that arm, unset means the intro sheet.
- **How it is read:** people who started a trial or bought, out of people who saw a paywall, per arm. About 80 people per arm in a month, so it is directional: unless one arm has at least double the other on 10 or more total, it is a tie and the one-screen paywall stays (fewer steps).
- **Known limit:** a Black Friday offer inside the test window must appear in both arms.

## D40 — Four push campaigns on an hourly local-time job

- **Date:** 2026-12-03
- **Slice:** post-launch (web only, no native build)
- **Tier:** 1
- **Context:** Nov 2 to Dec 1: 72% of app users active on only one day, median session 24 seconds, next-day return about 28 to 30% (the app median). Research report "Spritz first day retention". The wear log (0036) was the habit loop with nothing pointing back at it.
- **Choice:**
  - **Campaigns:**
    - `checkin`: 8am local, opt-in, only on unlogged days, backs off to Mon/Wed/Fri after 4 ignored
    - `day1_match`: the day after signup, 6pm local, once ever
    - `weekly_recap`: Sunday 6pm local, 2+ logged days
    - `winback`: inactive 7+ days, noon local, 2 per lapse, 6+ days apart
  - **Cap:** one capped push a day. Trial reminders and the check-in are exempt both ways.
  - **Settings:** four Account switches in `users.push_prefs`, mirrored as Android channels.
  - **Scheduling:** hourly via 24 once-a-day Vercel cron entries, one per hour.
  - **Not built:** price-drop alerts. `fragrance_prices` holds estimates, not live prices.
- **Decided by:** Josh (approved the design in chat 2026-12-03)
- **Why each part:**
  - **24 daily Vercel crons:** a single hourly Vercel cron needs the Pro plan and fails the deploy on Hobby, but Hobby allows up to 100 once-a-day entries per project. Vercel sends `CRON_SECRET` itself, so nothing is configured outside Vercel. GitHub Actions with repo secrets was drafted and dropped at Josh's call; `pg_cron` would need the secret stored in the database.
  - **Windows:** every campaign is a 3-hour local window plus a `push_sends` check, so delayed, dropped or doubled runs are harmless.
  - **Check-in opt-in, exempt from the cap:** it's a daily reminder, so it's off unless the person asks for it. Once they have, it shouldn't crowd out a pick.
  - **Streak copy:** follows the no-grace streak (07a3570). A day missed is a reset, and the copy only mentions a streak that is still alive.
- **Spec:** `docs/superpowers/specs/2026-12-03-push-campaigns-design.md`. Migration `0048_push_campaigns.sql`.

## D41 — Top 5 on the shelf, Save money smell great, and View all lists

- **Date:** 2026-12-05
- **Slice:** post-launch (web only, no native build)
- **Tier:** 1
- **Choice:**
  - **Top 5:** five numbered slots pinned above the Owned list. Bottles go in from an empty slot or the card menu; reorder with arrows in an Edit sheet, no drag. Free.
  - **Save money, smell great:** a rotating Men / Women list of bottles at $15 to $60 per 100 ml plus known dupes of pricier bottles, shown as "Alternative to X". In the Library and on both home screens. Shipped free 2026-12-05; moved behind Pro 2026-12-06 at Josh's call, gated like Seasonal (feature `save_money`).
  - **View all:** every special list row ends in a "View all" card that opens `/lists/[slug]`, a two-column grid of up to 50. Rows keep their 10 to 12 cards.
- **Decided by:** Josh (approved the design in chat 2026-12-05; added dupes to Save money at approval)
- **Why each part:**
  - **12 in the row, 50 on the page:** a row shows about two and a half cards per screen, so 50 in the row is around twenty swipes and roughly 600 bottle images on the home screen.
  - **Dupes in Save money:** Josh's call. They rank on the popularity of the bottle they stand in for. Generating dupes on demand stays Pro.
  - **Prices:** "From $X" only for a live retailer offer. A model estimate can qualify a bottle but is never shown as a figure.
  - **A list shows what it has:** the View all card appears only when the list is longer than the row, with the real count. The weekly feed rows ("Most searched this week") hold 7 entries today and stay that length until the collector is extended, which is a separate job.
  - **One write for the Top 5:** `set_collection_top5` rewrites the whole order in one transaction, so it cannot half-save.
- **Spec:** `docs/superpowers/specs/2026-12-05-top5-save-money-view-all-design.md`. Migration `0050_top5_and_save_money.sql`.

## D42 — Find it nearby (stores that carry the house)

- **Date:** 2026-12-06
- **Slice:** post-launch (web only, no native build)
- **Tier:** 1
- **Choice:**
  - **What it is:** a collapsed "Find it nearby" row on the fragrance page, under the action row. Location or ZIP in, the closest stores that carry the house out, with directions and a "Check stock" link to the retailer.
  - **Store data:** our own `stores` table, seeded from All The Places (CC0) and refreshed monthly. Not Google Places.
  - **Plan:** free, signed-out included.
  - **Houses:** top 100 by popularity first, every stockist row backed by a source URL, reviewed by Josh as a CSV before import.
  - **Native apps:** ZIP entry only until the next native build adds the location permission.
- **Decided by:** Josh (approved the design in chat 2026-12-06)
- **Why each part:**
  - **No in-stock claim:** Sephora and Ulta publish no stock API, and the sources that do expose stock are scrapes. The retailer's page stays the authority.
  - **Own table over Google Places:** Google allows storing only the place ID, so nothing can be cached, and each lookup costs 3 to 5 billable calls. The own table costs nothing per lookup. Known trade: All The Places reads retailers' public store locator pages, so it is open data rather than a licence from each retailer.
  - **Coarse location:** the browser rounds to a cell of about 2 km before calling the route and sorts by exact distance on the device. Nothing is logged or stored.
  - **Hidden without data:** a house with no stockist rows shows no section, so the code can ship before the data.
- **Spec:** `docs/superpowers/specs/2026-12-06-find-nearby-design.md`. Plan: `docs/superpowers/plans/2026-12-06-find-nearby.md`. Migration `0051_find_nearby.sql`.
- **As built:** the lookup is a POST with a JSON body rather than a cached GET, so the cell and ZIP never sit in a request URL or an access log. First stockist list covers Nordstrom and Ulta only (68 houses); the other eight retailers have stores but no stockist rows until each has a source. See spec section 11.

## D43 — Find it nearby: select stores, brand-owned stores, more shops link

- **Date:** 2026-12-07
- **Slice:** post-launch (web only, no native build)
- **Tier:** 1
- **Choice:**
  - **Select stores:** a stockist row is `most` or `select`. Select stores list after the confident ones and say "Select stores. Call ahead.", with a Call button when a phone number is on file.
  - **Brand-owned stores:** Bath & Body Works, Zara, Victoria's Secret, Lush, Abercrombie & Fitch, Hollister and Aesop map to their own stores.
  - **More fragrance shops nearby:** a link that opens the maps app searching for perfume stores, shown under any finished search including an empty one. No data, no API, no coordinates in the link.
  - **Stockists:** six retailers now have rows (Sephora, Ulta, Macy's, Nordstrom, Bloomingdale's, Dillard's), read from each retailer's own fragrance brand list and matched to catalog house names.
- **Decided by:** Josh (approved the three recommendations and then spec section 12 in chat 2026-12-07)
- **Why each part:**
  - **Select rather than leaving rows out:** 124 verified rows are for houses only some stores carry. Left out, niche houses get no answer; unlabelled, the page overclaims.
  - **Confident stores first:** a sure thing further away is a better first answer than a maybe next door.
  - **A link for independents:** no open dataset knows what an independent shop carries, so the page hands off to the maps app and says the shops may not carry the house.
  - **Not included:** luxury boutiques (not every one stocks fragrance), off-price and warehouse stores (stock changes weekly), Saks, Belk, Neiman Marcus and Von Maur (no stockist source yet).
- **Spec:** `docs/superpowers/specs/2026-12-06-find-nearby-design.md` section 12. Migration `0051_find_nearby.sql`, edited in place before first apply.


## D44 — Server-side `wear_logged` and `push_sent` analytics

- **Date:** 2026-12-11
- **Slice:** post-launch (web only)
- **Tier:** 2
- **Context:** The Dec 4–10 PostHog report could not measure the wear habit (no event for a log) or notification open rates (sends live only in Supabase `push_sends`).
- **Choice:**
  - **`wear_logged {streak, first_today, returning, bottles_today}`:** sent by the server from `POST /api/wear`, only when a new `wear_log` row is written. A duplicate re-log writes no row and sends nothing.
  - **`push_sent {campaign, platform, delivered, status}`:** sent by the server for every notification handed to Apple or Google, from all three senders (hourly campaigns, scan follow-up, trial reminders). Status 0 means a transport error.
  - **Who both are attached to:** the Clerk user id, the same distinct id the app's `push_opened` uses.
- **Decided by:** Josh (approved in chat 2026-12-11)
- **Why server-side:** the server is the witness that the row was written or the provider answered. Ad blockers and app suspension can't drop it. `captureServer` never throws and caps at 3 s.

## D45 — Find a fragrance: filter by gender, house, family and notes

- **Date:** 2026-12-11
- **Slice:** post-launch (web only, no native build)
- **Tier:** 1
- **Choice:**
  - **Where:** a "Find a fragrance" section on the signed-in Home feed under "Based on what you wear", and on Library under the Browse cards. Results open on their own page, `/find`, with the filters in the URL.
  - **Gender:** one or more, exact. Masculine alone leaves out Unisex.
  - **House:** one or more from a typeahead. Any picked house counts.
  - **Family:** one or more of the 17 families. A bottle must sit in every picked family.
  - **Notes:** typed (commas add several) or picked from pills for the 28 most common notes, 8 showing. Every note is required. With three or more notes, bottles missing exactly one follow as "Close matches".
  - **Pills:** family and note pills carry their catalogued colour; picked is the same colour darker with an ink outline.
  - **Plan:** free, signed-out included.
- **Decided by:** Josh (reworked the Figma frames and approved in chat 2026-12-11)
- **Why each part:**
  - **Own page for results:** Back returns to the same list, the link can be shared, and Home and Library don't grow mid-scroll. The button shows the count first, so the tap is never a guess.
  - **Every note required, close matches after:** in the local scrape files frankincense + myrrh + patchouli is 5 bottles with all three, 153 with two, 3,737 with any. All-only reads thin and any-of is mostly "has patchouli".
  - **No close matches for two notes:** missing one of two is half the request.
  - **Free:** no per-use cost, and every result leads to a bottle page with a Buy link.
- **Spec:** `docs/superpowers/specs/2026-12-11-find-a-fragrance-design.md` (section 9 for what changed at approval). Migration `0053_find_fragrances_filtered.sql`.

## D46 — Asking for gender, and opening lists on the user's side

- **Date:** 2026-12-11
- **Slice:** post-launch (web only, no native build)
- **Tier:** 1
- **Choice:**
  - **The question:** "What's your gender?" with Male, Female, Other, and a quieter "Prefer not to say". Optional everywhere.
  - **New accounts:** asked as the first step of `/welcome`, not inside the sign-up form.
  - **Current accounts:** asked once in a bottom sheet on a later app open. Once per account, not per device. Closing it counts as "Prefer not to say".
  - **Stored:** `users.gender` and `users.gender_asked_at`, plus the PostHog person property `gender`. Changeable and clearable under Account. Not used for ads, not sold, not shared with retailers.
  - **Used, step 1:** the Men / Women toggles (Seasonal, Save money, View all) open on the user's side, and Library lists "Top scents for women" first for Female. Other and "Prefer not to say" see what everyone saw before.
  - **Used, step 2 (not built):** a "Suggested for you" row and whether Try next filters by gender, as its own spec once answers are coming in.
- **Decided by:** Josh (approved all seven recommendations in chat 2026-12-11)
- **Why each part:**
  - **`/welcome` rather than the sign-up form:** sign-up is Clerk's form, Google and Apple sign-ups never show a form, and the native apps use their own buttons. Every new account lands on `/welcome`.
  - **A way past the question:** a required gender question costs sign-ups and reads badly in app review.
  - **Nothing hidden:** the answer only changes which side opens first. Unisex bottles are already in both lists.
  - **Try next left alone for now:** it is built from what the person owns, so someone who owns a bottle marketed to another gender should still see what is close to it.
- **Josh, outside the code:** declare gender on the Google Play Data safety form (Personal info, Other info) and the Apple privacy label; name the category in the next legal pass.
- **Spec:** `docs/superpowers/specs/2026-12-11-user-gender-design.md`. Migration `0054_user_gender.sql`.

## D47 — Hold the first-session paywall until the first shelf add

- **Date:** 2026-12-19
- **Slice:** post-launch (web only, no native build)
- **Tier:** 1
- **Context:** Dec 12–18, 77 new app users. 59 (77%) saw a paywall in their first 30 minutes, 38 (49%) before adding any bottle, and only 28 (36%) added a bottle in that first half hour. Most of the people who left early were signed-out guests who hit the first-fragrance paywall and never made an account. Research ("Spritz first day retention") found no published evidence that early paywalls cost retention, but recommended testing a paywall after the first payoff.
- **Choice:**
  - **New devices (`rule: "shelf_first"`):** `first_fragrance` and `shelf_library` are held until the first shelf add. That add can come from the fragrance page, Shelf search or the welcome picks.
  - **Then:** one paywall, `after_first_shelf_add`, on the next screen change, once per device. It replaces `first_fragrance`.
  - **Unchanged:** Pro gates, the paywall on tapping a Pro feature, `weekly_open`, and one paywall per session.
  - **Who keeps the D39 rules (`legacy`):** devices that had paywall state before this change or saw the old intro sheet, and signed-in accounts that already have a bottle (`/api/trial` now returns `hasShelf`).
  - **Tagging:** every PostHog event carries `paywall_rule`.
- **Read:** a before/after comparison, not an A/B test (about 75 new users a week). Baseline Dec 12–18 new users:

  | Metric | Baseline |
  |---|---|
  | Added a bottle in the first 30 minutes | 36% |
  | Saw a paywall in the first 30 minutes | 77% |
  | Saw a paywall before any bottle | 49% |
  | Trial or purchase within 7 days | 3 (of 77) |
  | Came back on another day | read once the week matures |
- **Decided by:** Josh (approved in chat 2026-12-19)

## D48 — New Year price on Annual (Dec 28, 2026 to Jan 10, 2027)

- **Decision:** Annual is $19.99 for the first year, then $29.99. Monthly trial and Lifetime unchanged. Never extended. Not offered in the UK. Website joins only once Stripe's renewal reminder emails are on.
- **How:** `lib/sale.ts` holds the switch, dates and copy. The promotion (banner, gate lines, tags) follows the switch; the Annual price always follows what will be charged (`firstYear` in `lib/native/purchases.ts` for the apps, `lib/sale-server.ts` for the web).
- **iPhone:** Apple allows one intro offer per person across Monthly and Annual, so anyone who has had the trial sees the regular price.
- **Also fixed:** both billing webhooks check for another active plan before downgrading someone to Free.
- **Check:** `npm run test:sale`. "+paywalla" / "+paywallb" accounts see the sale while the switch is off.
- **Decided by:** Josh (approved in chat 2026-12-26)

## D49 — App sign-in: end the old session first, close the sheet first

- **Seen (2026-12-27 recording):** "Unauthorized request" JSON after choosing a Google account, then a second try stuck on "Choose an account" for 35 seconds.
- **Cause 1:** the browser sheet still held the previous session; `/native-auth/go` signed it out and started Google in the same breath, and Clerk refused Google's reply. **Fix:** `/native-auth/start` ends that session on the server first, and on iPhone `/native-auth/complete` ends the sheet's session once the app has its ticket (Android's sheet shares Chrome's cookies, so not there). Account switching (D30) still works.
- **Cause 2:** the app finished signing in behind the full-screen sheet, where iOS pauses it. **Fix:** close the sheet, then exchange the ticket. The sign-in wall stays up with "Signing you in" until the signed-in page is ready.
- **Measure:** `native_signin` { step: started / returned / complete / failed, ms }.

## D50 — Tabs loaded ahead, spray on the graphics layer

- **Tabs:** in the app, every tab's full page is loaded ahead and reused for up to five minutes; the pill moves on tap; the Shelf draws from memory and updates behind. Shelf and wear changes call `markTabsStale()` (`lib/tab-fresh.ts`) so the next page refreshes itself.
- **Spray:** 220 plain elements on one timeline with no delays, instead of SVG circles, so app start-up can't stall it. Same droplets and timing.

## D51 — Top bar follows the session live; sale banner for empty shelves

- **Seen (2026-12-27 recording):** right after creating an account in the app, the top bar still said "Sign in"; tapping it opened /sign-in, which returned Home, seven times in 45 seconds. The account and session were fine.
- **Cause:** the bar's account corner was decided on the server inside the root layout, which is not redrawn when moving between pages.
- **Fix:** `components/nav-account.tsx` reads the session in the browser, and any sign-in, sign-out or account switch refreshes the current page and the next one (`useFreshAfterSignIn` in `components/bottom-nav.tsx`).
- **Sale:** the Home banner also shows to signed-in people with no bottles. Tester accounts see it as a preview even when their store account can't have the offer, with the reason. `store_prices_loaded.annual_offer_state` says eligible / not_eligible / none.
- **Banner button (2026-12-29):** 27 people saw the banner and none tapped its small "See Pro" link, so it is now a full-width "Get your first year for $19.99" button. Banner events carry `style: "button"` from here on.

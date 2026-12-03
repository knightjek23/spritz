// Unit tests for the push campaign clock and prefs rules: `npm run test:push-schedule`.
// Pure functions only. Spec: docs/superpowers/specs/2026-12-03-push-campaigns-design.md (D40).

import assert from "node:assert/strict";
import {
  FALLBACK_TZ,
  addDays,
  checkinDueToday,
  hashOf,
  inWindow,
  localClock,
  localDayOf,
  safeZone,
} from "../lib/push-schedule";
import { CAP_EXEMPT_CAMPAIGNS, allows, channelFor, resolvePrefs } from "../lib/push-prefs";

let pass = 0;
function ok(name: string) {
  pass++;
  console.log(`  ok  ${name}`);
}

// Sunday 2026-12-06 16:07 UTC = 08:07 Pacific (PST, UTC-8).
const SUN_0807_PT = new Date("2026-12-06T16:07:00Z");

{
  const c = localClock(SUN_0807_PT, "America/Los_Angeles");
  assert.deepEqual(c, { day: "2026-12-06", hour: 8, weekday: 0 });
  ok("Pacific clock: day, hour, Sunday");
}
{
  const c = localClock(SUN_0807_PT, "America/New_York");
  assert.deepEqual(c, { day: "2026-12-06", hour: 11, weekday: 0 });
  ok("New York is 3 hours ahead");
}
{
  // 16:07 UTC is 01:07 the next day in Tokyo (UTC+9).
  const c = localClock(SUN_0807_PT, "Asia/Tokyo");
  assert.deepEqual(c, { day: "2026-12-07", hour: 1, weekday: 1 });
  ok("Tokyo has already rolled to Monday");
}
{
  // Midnight must be hour 0, not 24 (h23 cycle).
  const c = localClock(new Date("2026-12-06T08:00:00Z"), "America/Los_Angeles");
  assert.equal(c.hour, 0);
  ok("midnight is hour 0");
}
{
  assert.equal(safeZone("Not/AZone"), FALLBACK_TZ);
  assert.equal(safeZone(null), FALLBACK_TZ);
  assert.equal(safeZone("Europe/London"), "Europe/London");
  assert.deepEqual(localClock(SUN_0807_PT, "garbage"), localClock(SUN_0807_PT, null));
  ok("unknown or missing zones fall back to Pacific");
}
{
  // Signed up 11pm Pacific Dec 5 = 07:00 UTC Dec 6. Local signup day is Dec 5.
  assert.equal(localDayOf("2026-12-06T07:00:00Z", "America/Los_Angeles"), "2026-12-05");
  assert.equal(localDayOf("2026-12-06T07:00:00Z", "Europe/London"), "2026-12-06");
  ok("local day of an instant depends on the zone");
}
{
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addDays("2026-11-01", 1), "2026-11-02"); // DST end, no drift
  ok("addDays crosses month, year and DST cleanly");
}
{
  assert.equal(inWindow(7, 8), false);
  assert.equal(inWindow(8, 8), true);
  assert.equal(inWindow(10, 8), true);
  assert.equal(inWindow(11, 8), false);
  ok("8am window is 8, 9, 10");
}
{
  for (let ignored = 0; ignored < 4; ignored++) {
    for (let wd = 0; wd < 7; wd++) assert.equal(checkinDueToday(wd, ignored), true);
  }
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 6].map((wd) => checkinDueToday(wd, 4)),
    [false, true, false, true, false, true, false],
  );
  ok("check-in backs off to Mon/Wed/Fri after 4 ignored");
}
{
  assert.equal(hashOf("a:2026-12-06"), hashOf("a:2026-12-06"));
  assert.notEqual(hashOf("a:2026-12-06"), hashOf("a:2026-12-07"));
  ok("copy rotation hash is stable per user-day");
}
{
  assert.deepEqual(resolvePrefs({}), { checkin: false, recap: true, picks: true, account: true });
  assert.deepEqual(resolvePrefs(null), { checkin: false, recap: true, picks: true, account: true });
  assert.deepEqual(resolvePrefs({ checkin: true, picks: "yes" }), {
    checkin: true,
    recap: true,
    picks: true,
    account: true,
  });
  ok("prefs: missing or junk keys mean the default; check-in starts off");
}
{
  assert.equal(allows({}, "checkin"), false);
  assert.equal(allows({ checkin: true }, "checkin"), true);
  assert.equal(allows({ picks: false }, "day1_match"), false);
  assert.equal(allows({ picks: false }, "winback"), false);
  assert.equal(allows({ picks: false }, "scan_followup"), false);
  assert.equal(allows({ picks: false }, "weekly_recap"), true);
  assert.equal(allows({ account: false }, "trial_day5"), false);
  ok("each campaign answers to its own switch");
}
{
  assert.equal(channelFor("scan_followup"), "spritz_followups");
  assert.equal(channelFor("checkin"), "spritz_checkin");
  assert.equal(channelFor("trial_day7"), "spritz_account");
  assert.ok(CAP_EXEMPT_CAMPAIGNS.includes("checkin"));
  assert.ok(!CAP_EXEMPT_CAMPAIGNS.includes("winback"));
  ok("channels and cap exemptions");
}

console.log(`\n${pass} passed`);

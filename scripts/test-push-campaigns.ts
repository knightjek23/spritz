// Campaign selection tests for the hourly push job: `npm run test:push-campaigns`.
// Dry runs of lib/push-campaigns.ts against an in-memory Supabase stand-in,
// so the rules (windows, once-ever, per-lapse limits, the cap, prefs) are
// checked without a database or a real send. Run with the react-server
// `server-only` is stubbed below (it throws outside a React Server build).
// Spec: docs/superpowers/specs/2026-12-03-push-campaigns-design.md (D40).

import assert from "node:assert/strict";
import Module from "node:module";

// `server-only` throws when loaded outside Next's server build. Point it
// at an empty module before lib/push-campaigns is loaded.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M = Module as any;
const origResolve = M._resolveFilename;
M._resolveFilename = function (request: string, ...rest: unknown[]) {
  if (request === "server-only") return require.resolve("./server-only-stub.cjs");
  return origResolve.call(this, request, ...rest);
};

type RunHourly = typeof import("../lib/push-campaigns").runHourly;
let runHourly: RunHourly;
type Deliver = typeof import("../lib/push-deliver");
let deliverMod: Deliver;

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

/** Just enough of the supabase-js query builder for runHourly. */
function fakeSupabase(tables: Tables, rpc: Record<string, (args: Row) => Row[]> = {}) {
  function query(table: string) {
    const preds: Array<(r: Row) => boolean> = [];
    let order: { col: string; asc: boolean } | null = null;
    let limit = Infinity;
    let head = false;
    const b = {
      select(_cols: string, opts?: { count?: string; head?: boolean }) {
        head = !!opts?.head;
        return b;
      },
      eq(c: string, v: unknown) { preds.push((r) => r[c] === v); return b; },
      in(c: string, vs: unknown[]) { preds.push((r) => vs.includes(r[c])); return b; },
      gte(c: string, v: string) { preds.push((r) => String(r[c]) >= v); return b; },
      lte(c: string, v: string) { preds.push((r) => String(r[c]) <= v); return b; },
      gt(c: string, v: string) { preds.push((r) => String(r[c]) > v); return b; },
      not(c: string, _op: string, _v: unknown) { preds.push((r) => r[c] !== null && r[c] !== undefined); return b; },
      order(c: string, o?: { ascending?: boolean }) { order = { col: c, asc: o?.ascending !== false }; return b; },
      limit(n: number) { limit = n; return b; },
      then(resolve: (v: { data: Row[] | null; error: null; count: number }) => unknown) {
        let rows = (tables[table] ?? []).filter((r) => preds.every((p) => p(r)));
        if (order) {
          const { col, asc } = order;
          rows = [...rows].sort((x, y) => (String(x[col]) < String(y[col]) ? -1 : 1) * (asc ? 1 : -1));
        }
        rows = rows.slice(0, limit);
        return Promise.resolve({ data: head ? null : rows, error: null, count: rows.length }).then(resolve);
      },
    };
    return b;
  }
  let seq = 0;
  function from(t: string) {
    const q = query(t) as ReturnType<typeof query> & Record<string, unknown>;
    q.insert = (row: Row) => {
      const withId = { id: `row-${++seq}`, ...row };
      (tables[t] ??= []).push(withId);
      const single = () => Promise.resolve({ data: { id: withId.id }, error: null });
      return { select: () => ({ single }) };
    };
    q.update = (vals: Row) => ({
      eq: (c: string, v: unknown) => {
        for (const r of tables[t] ?? []) if (r[c] === v) Object.assign(r, vals);
        return Promise.resolve({ data: null, error: null });
      },
    });
    return q;
  }
  return {
    from,
    rpc: (name: string, args: Row) => Promise.resolve({ data: rpc[name]?.(args) ?? [], error: null }),
  };
}

const HOUR = 3600e3;
const DAY = 24 * HOUR;
const iso = (ms: number) => new Date(ms).toISOString();

const AVENTUS = { id: "f-aventus", name: "Aventus", house: "Creed" };
const LAYTON = { id: "f-layton", name: "Layton", house: "Parfums de Marly" };
const LEMALE = { id: "f-lemale", name: "Le Male", house: "Jean Paul Gaultier" };

function token(userId: string, lastSeen: string) {
  return { id: `t-${userId}`, user_id: userId, token: `tok-${userId}`, platform: "ios", enabled: true, last_seen: lastSeen };
}
function user(id: string, extra: Row = {}) {
  return { id, timezone: "America/Los_Angeles", created_at: "2026-10-01T00:00:00Z", last_active_at: null, push_prefs: {}, ...extra };
}

async function run(at: string, tables: Tables, seasonal: string[] = []) {
  const supabase = fakeSupabase(tables, {
    find_similar_fragrances: () => [AVENTUS, LAYTON, LEMALE],
  });
  return runHourly({
    now: new Date(at),
    dryRun: true,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    deps: { supabase: supabase as any, seasonalIds: async () => new Set(seasonal) },
  });
}

let pass = 0;
const ok = (n: string) => { pass++; console.log(`  ok  ${n}`); };

// Times. PST = UTC-8. Sunday 2026-12-06.
const SUN_0807 = "2026-12-06T16:07:00Z";
const SUN_0907 = "2026-12-06T17:07:00Z";
const SUN_1207 = "2026-12-06T20:07:00Z";
const SUN_1807 = "2026-12-07T02:07:00Z";
const nowMs = (s: string) => Date.parse(s);

async function main() {
runHourly = (await import("../lib/push-campaigns")).runHourly;
deliverMod = await import("../lib/push-deliver");
const { wearLoggedProps } = await import("../lib/wear-analytics");
// ---- check-in
{
  const base = (): Tables => ({
    push_tokens: [token("u1", iso(nowMs(SUN_0807) - 2 * HOUR))],
    users: [user("u1", { push_prefs: { checkin: true }, last_active_at: iso(nowMs(SUN_0807) - 2 * HOUR) })],
    collection_items: [{ user_id: "u1", fragrance_id: LEMALE.id, status: "own", added_at: "2026-11-01", fragrance: LEMALE }],
    wear_log: [
      { user_id: "u1", worn_on: "2026-12-04", created_at: "2026-12-04T17:00:00Z" },
      { user_id: "u1", worn_on: "2026-12-05", created_at: "2026-12-05T17:00:00Z" },
    ],
    push_sends: [],
  });

  let r = await run(SUN_0807, base());
  assert.equal(r.checkin.sent, 1, JSON.stringify(r.checkin));
  assert.match(r.checkin.details[0], /Day 3 is one tap away/);
  ok("check-in at 08:07 local, streak copy (logged Fri + Sat)");

  r = await run("2026-12-06T15:07:00Z", base()); // 07:07
  assert.equal(r.checkin.sent, 0);
  ok("no check-in before 8am");

  const t = base();
  t.push_sends = [{ user_id: "u1", campaign: "checkin", sent_at: "2026-12-06T16:07:30Z" }];
  r = await run(SUN_0907, t);
  assert.equal(r.checkin.sent, 0);
  ok("one check-in per morning (09:07 rerun sends nothing)");

  const t2 = base();
  t2.wear_log.push({ user_id: "u1", worn_on: "2026-12-06", created_at: "2026-12-06T15:50:00Z" });
  r = await run(SUN_0807, t2);
  assert.equal(r.checkin.sent, 0);
  ok("already logged today: no check-in");

  const t3 = base();
  t3.users = [user("u1", { push_prefs: {} })];
  r = await run(SUN_0807, t3);
  assert.equal(r.checkin.sent, 0);
  ok("check-in is opt-in");

  const t4 = base();
  // 4 check-ins since the last log (Sat), today is Sunday -> backed off.
  t4.wear_log = [{ user_id: "u1", worn_on: "2026-11-28", created_at: "2026-11-28T17:00:00Z" }];
  t4.push_sends = [2, 3, 4, 5].map((d) => ({ user_id: "u1", campaign: "checkin", sent_at: iso(nowMs(SUN_0807) - d * DAY) }));
  r = await run(SUN_0807, t4);
  assert.equal(r.checkin.sent, 0);
  r = await run("2026-12-07T16:07:00Z", t4); // Monday 08:07
  assert.equal(r.checkin.sent, 1);
  ok("after 4 ignored, only Mon/Wed/Fri");
}

// ---- day-1 match
{
  // Signed up Sat 20:00 PT = Sun 04:00Z.
  const created = "2026-12-06T04:00:00Z";
  const base = (lastActive: string): Tables => ({
    push_tokens: [token("n1", created)],
    users: [user("n1", { created_at: created, last_active_at: lastActive })],
    collection_items: [{ user_id: "n1", fragrance_id: AVENTUS.id, status: "own", added_at: created, fragrance: AVENTUS }],
    wear_log: [],
    push_sends: [],
  });

  let r = await run(SUN_1807, base(created));
  assert.equal(r.day1_match.sent, 1, JSON.stringify(r.day1_match));
  assert.match(r.day1_match.details[0], /Since you own Aventus, you'd probably like Layton by Parfums de Marly\./);
  assert.match(r.day1_match.details[0], /\/fragrance\/f-layton/);
  ok("day-1 match: next local day at 18:07, skips bottles already on the shelf");

  r = await run(SUN_1807, base("2026-12-06T19:00:00Z")); // came back Sun 11am
  assert.equal(r.day1_match.sent, 0);
  ok("came back the next day: no day-1 push");

  const t = base(created);
  t.push_sends = [{ user_id: "n1", campaign: "day1_match", sent_at: "2026-12-06T02:00:00Z" }];
  r = await run(SUN_1807, t);
  assert.equal(r.day1_match.sent, 0);
  ok("day-1 match is once ever");

  r = await run(SUN_1207, base(created));
  assert.equal(r.day1_match.sent, 0);
  ok("not outside the evening window");
}

// ---- weekly recap + cap
{
  const t: Tables = {
    push_tokens: [token("r1", "2026-12-06T18:00:00Z")],
    users: [user("r1", { last_active_at: "2026-12-06T18:00:00Z" })],
    collection_items: [],
    wear_log: [
      { user_id: "r1", worn_on: "2026-12-01", created_at: "x", fragrance: LEMALE },
      { user_id: "r1", worn_on: "2026-12-03", created_at: "x", fragrance: LEMALE },
      { user_id: "r1", worn_on: "2026-12-05", created_at: "x", fragrance: AVENTUS },
      { user_id: "r1", worn_on: "2026-11-20", created_at: "x", fragrance: LAYTON },
    ],
    push_sends: [],
  };
  let r = await run(SUN_1807, t);
  assert.equal(r.weekly_recap.sent, 1);
  assert.match(r.weekly_recap.details[0], /You wore 2 bottles this week\. Most reached for: Le Male\./);
  ok("Sunday recap: bottles this week, most reached for");

  t.push_sends = [{ user_id: "r1", campaign: "scan_followup", sent_at: "2026-12-06T18:00:00Z" }];
  r = await run(SUN_1807, t);
  assert.equal(r.weekly_recap.sent, 0);
  ok("capped: a scan follow-up earlier today blocks the recap");

  t.push_sends = [{ user_id: "r1", campaign: "checkin", sent_at: "2026-12-06T16:07:00Z" }];
  r = await run(SUN_1807, t);
  assert.equal(r.weekly_recap.sent, 1);
  ok("the morning check-in doesn't count against the cap");
}

// ---- win-back
{
  const lastActive = iso(nowMs(SUN_1207) - 8 * DAY);
  const base = (): Tables => ({
    push_tokens: [token("w1", lastActive)],
    users: [user("w1", { last_active_at: lastActive })],
    collection_items: [
      { user_id: "w1", fragrance_id: LAYTON.id, status: "wishlist" },
      { user_id: "w1", fragrance_id: LEMALE.id, status: "wishlist" },
      { user_id: "w1", fragrance_id: AVENTUS.id, status: "own" },
    ],
    wear_log: [],
    push_sends: [],
  });
  let r = await run(SUN_1207, base(), [LAYTON.id, LEMALE.id, AVENTUS.id]);
  assert.equal(r.winback.sent, 1);
  assert.match(r.winback.details[0], /Winter picks just updated" \/ "2 of them are on your wishlist/);
  ok("win-back after 7 days, counts wishlist overlap only");

  const t = base();
  t.push_sends = [{ user_id: "w1", campaign: "winback", sent_at: iso(nowMs(SUN_1207) - 2 * DAY) }];
  r = await run(SUN_1207, t);
  assert.equal(r.winback.sent, 0);
  ok("win-backs at least 6 days apart");

  t.push_sends = [{ user_id: "w1", campaign: "winback", sent_at: iso(nowMs(SUN_1207) - 7 * DAY) }];
  // lastActive was 8 days ago, so a send 7 days ago is in this lapse
  r = await run(SUN_1207, t);
  assert.equal(r.winback.sent, 1);
  t.push_sends.push({ user_id: "w1", campaign: "winback", sent_at: iso(nowMs(SUN_1207) - 1 * HOUR - 6 * DAY) });
  r = await run(SUN_1207, t);
  assert.equal(r.winback.sent, 0);
  ok("two win-backs per lapse, then silence");

  const t2 = base();
  t2.users = [user("w1", { last_active_at: lastActive, push_prefs: { picks: false } })];
  r = await run(SUN_1207, t2);
  assert.equal(r.winback.sent, 0);
  ok("Picks for you off: no win-back");

  const t3 = base();
  t3.users = [user("w1", { last_active_at: iso(nowMs(SUN_1207) - 3 * DAY) })];
  t3.push_tokens = [token("w1", iso(nowMs(SUN_1207) - 3 * DAY))];
  r = await run(SUN_1207, t3);
  assert.equal(r.winback.sent, 0);
  ok("active 3 days ago: no win-back");
}

// ---- D44 analytics: push_sent from deliver()
{
  const captured: Array<{ id: string; event: string; props: Record<string, unknown> }> = [];
  deliverMod.__setDeliverHooks({
    capture: async (id: string, event: string, props: Record<string, unknown> = {}) => {
      captured.push({ id, event, props });
    },
    apns: async () => ({ status: 200, reason: null, tokenDead: false }),
    fcm: async () => ({ status: 404, reason: "UNREGISTERED", tokenDead: true }),
  } as unknown as Parameters<Deliver["__setDeliverHooks"]>[0]);
  const tables: Tables = { push_sends: [], push_tokens: [] };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = fakeSupabase(tables) as any;
  const tally = deliverMod.emptyTally();
  await deliverMod.deliver(
    sb,
    "u1",
    [
      { id: "t-ios", user_id: "u1", token: "a", platform: "ios" },
      { id: "t-and", user_id: "u1", token: "b", platform: "android" },
    ],
    { campaign: "day1_match", title: "t", body: "b", path: "/", distinctId: "user_clerk1" },
    tally,
  );
  assert.equal(captured.length, 2);
  assert.deepEqual(captured[0], {
    id: "user_clerk1",
    event: "push_sent",
    props: { campaign: "day1_match", platform: "ios", delivered: true, status: 200 },
  });
  assert.deepEqual(captured[1].props, { campaign: "day1_match", platform: "android", delivered: false, status: 404 });
  assert.equal(tally.sent, 1);
  assert.equal(tables.push_sends.length, 2);
  ok("push_sent per token, keyed on the Clerk id, with delivered + status");

  captured.length = 0;
  await deliverMod.deliver(
    sb,
    "u2",
    [{ id: "t2", user_id: "u2", token: "c", platform: "ios" }],
    { campaign: "checkin", title: "t", body: "b", path: "/" },
    deliverMod.emptyTally(),
  );
  assert.equal(captured.length, 0);
  ok("no Clerk id, no push_sent (never an anonymous person)");
}

// ---- D44 analytics: wear_logged
{
  assert.equal(wearLoggedProps({ inserted: 0, streak: 3, firstToday: false, returning: false, bottlesToday: 1 }), null);
  ok("re-logging the same bottle the same day sends nothing");
  assert.deepEqual(wearLoggedProps({ inserted: 1, streak: 4, firstToday: true, returning: false, bottlesToday: 1 }), {
    streak: 4,
    first_today: true,
    returning: false,
    bottles_today: 1,
  });
  ok("a new log sends streak, first_today, returning, bottles_today");
}

console.log(`\n${pass} passed`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

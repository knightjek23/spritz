// GET /api/cron/push-hourly
//
// The hourly push campaigns (D40, lib/push-campaigns.ts): day-1 match,
// weekly recap, win-back, morning check-in. Each one is a window in the
// person's local time, so this has to run every hour; the daily route
// (push-scan-followup) keeps the scan follow-up and trial reminders.
//
// Called by Vercel Cron, same as the daily route: vercel.json lists it 24
// times, once per hour of the day ("7 H * * *"; Vercel allows several
// entries on one path). Each entry runs once a day, which is what the Hobby
// plan allows, and together they make an hourly job. Vercel sends
// CRON_SECRET as the bearer itself; anything else is a 401. On Hobby a
// run can land anywhere in its hour, which the 3-hour campaign windows
// absorb. Idempotent: a second call in the same hour sends nothing new.
//
// ?user=<app user id> restricts the run to one person, for testing.
// ?dry=1 reports who would get what and sends nothing.
// ?at=<ISO time> pretends it's that time (dry runs only), e.g. to see
// Sunday's recap list on a Wednesday.

import { NextResponse } from "next/server";
import { runHourly } from "@/lib/push-campaigns";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const header = req.headers.get("authorization") ?? "";
  if (!secret || header !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const params = new URL(req.url).searchParams;
  const only = params.get("user") ?? undefined;
  const dryRun = params.get("dry") === "1";
  const atRaw = params.get("at");
  const at = dryRun && atRaw && !Number.isNaN(Date.parse(atRaw)) ? new Date(atRaw) : undefined;
  try {
    const result = await runHourly({ onlyUserId: only, dryRun, now: at });
    console.log("[cron/push-hourly]", JSON.stringify(result));
    return NextResponse.json(result);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[cron/push-hourly] failed", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

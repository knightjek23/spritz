// Local-time arithmetic for the hourly push job (D40). Pure: every function
// takes the clock as an argument, so scripts/test-push-schedule.ts can pin
// it.
//
// Every campaign is a WINDOW, not an instant: "first run at or after 08:00
// local, until 11:00". Vercel Cron on Hobby fires anywhere inside its hour and can miss a run,
// so a 3-hour window plus the push_sends "already sent" checks means a late
// or missing run costs nothing and a repeated one sends nothing twice.

export const FALLBACK_TZ = "America/Los_Angeles";
export const WINDOW_HOURS = 3;

const fmtCache = new Map<string, Intl.DateTimeFormat>();

function formatter(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
      weekday: "short",
    });
    fmtCache.set(tz, f);
  }
  return f;
}

/** A zone Intl accepts, else the fallback. Guards against junk from a client. */
export function safeZone(tz: string | null | undefined): string {
  if (!tz) return FALLBACK_TZ;
  try {
    formatter(tz);
    return tz;
  } catch {
    return FALLBACK_TZ;
  }
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export interface LocalClock {
  /** YYYY-MM-DD in the zone. */
  day: string;
  /** 0–23 in the zone. */
  hour: number;
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
}

export function localClock(at: Date, tz: string | null | undefined): LocalClock {
  const parts = formatter(safeZone(tz)).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    day: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")) % 24,
    weekday: WEEKDAYS.indexOf(get("weekday")),
  };
}

/** The local calendar day an instant fell on. */
export function localDayOf(iso: string, tz: string | null | undefined): string {
  return localClock(new Date(iso), tz).day;
}

/** Shift a YYYY-MM-DD by whole days. */
export function addDays(day: string, delta: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  return new Date(d.getTime() + delta * 86_400_000).toISOString().slice(0, 10);
}

/** True when `hour` is in [start, start + WINDOW_HOURS). */
export function inWindow(hour: number, start: number, width = WINDOW_HOURS): boolean {
  return hour >= start && hour < start + width;
}

/** After this many check-ins in a row with no log since, back off. */
export const CHECKIN_BACKOFF_AFTER = 4;
/** Mon, Wed, Fri. */
export const CHECKIN_BACKOFF_DAYS = [1, 3, 5];

export function checkinDueToday(weekday: number, ignoredInARow: number): boolean {
  if (ignoredInARow < CHECKIN_BACKOFF_AFTER) return true;
  return CHECKIN_BACKOFF_DAYS.includes(weekday);
}

/** Small stable hash for "rotate copy by user + day". */
export function hashOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

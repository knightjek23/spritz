// The `wear_logged` analytics event (D44). Pure, so the "only a real new
// log counts" rule is testable (scripts/test-push-campaigns.ts).
//
// Sent by the server from POST /api/wear, keyed on the Clerk user id. A
// re-log of a bottle already logged that day writes no row (the upsert
// ignores duplicates), so it sends nothing: one event = one new wear_log row.

export interface WearLoggedProps {
  /** Streak including the logged day. */
  streak: number;
  /** First bottle logged for that day. */
  first_today: boolean;
  /** First log after a broken streak (the "Welcome back" case). */
  returning: boolean;
  /** Bottles logged for that day after this write. */
  bottles_today: number;
}

export function wearLoggedProps(input: {
  inserted: number;
  streak: number;
  firstToday: boolean;
  returning: boolean;
  bottlesToday: number;
}): WearLoggedProps | null {
  if (input.inserted < 1) return null;
  return {
    streak: input.streak,
    first_today: input.firstToday,
    returning: input.returning,
    bottles_today: input.bottlesToday,
  };
}

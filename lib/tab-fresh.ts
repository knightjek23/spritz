// Keeps the pre-loaded tabs honest.
//
// The app loads every tab ahead of time and reuses that copy for up to five
// minutes (components/bottom-nav.tsx). Adding a bottle, removing one or
// editing the wear log makes those copies out of date, so whoever makes the
// change calls markTabsStale(). The next tab tap still opens instantly; the
// nav then refreshes it in place.

let stale = false;

/** Fired after a page refreshes itself, which also drops the loaded tabs. */
export const REWARM_EVENT = "spritz:tabs-rewarm";

export function rewarmTabs(): void {
  window.dispatchEvent(new Event(REWARM_EVENT));
}

export function markTabsStale(): void {
  stale = true;
}

/** True once after a change; asking clears it. */
export function takeTabsStale(): boolean {
  const was = stale;
  stale = false;
  return was;
}

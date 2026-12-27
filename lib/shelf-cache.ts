// The last shelf the app loaded, per account and tab (Own / Tried /
// Wishlist), so opening Shelf draws it at once and checks for changes behind
// it instead of showing a loader every time. Memory only: a cold launch
// starts empty and signing in as someone else never sees another account's.

const cache = new Map<string, unknown[]>();
const inFlight = new Map<string, Promise<void>>();

const keyFor = (userId: string, status: string) => `${userId}:${status}`;

export function cachedShelf<T>(userId: string | null | undefined, status: string): T[] | null {
  if (!userId) return null;
  return (cache.get(keyFor(userId, status)) as T[] | undefined) ?? null;
}

export function cacheShelf(userId: string | null | undefined, status: string, items: unknown[]): void {
  if (userId) cache.set(keyFor(userId, status), items);
}

/** Load the Own tab ahead of time. Does nothing if it is already here. */
export function warmShelf(userId: string): Promise<void> {
  const key = keyFor(userId, "own");
  if (cache.has(key)) return Promise.resolve();
  let load = inFlight.get(key);
  if (!load) {
    load = fetch("/api/collection?status=own")
      .then((r) => (r.ok ? (r.json() as Promise<{ items?: unknown[] }>) : null))
      .then((d) => {
        // The Shelf itself may have loaded a newer copy meanwhile.
        if (d && !cache.has(key)) cache.set(key, d.items ?? []);
      })
      .catch(() => {
        /* offline: the Shelf loads it when opened */
      })
      .finally(() => inFlight.delete(key));
    inFlight.set(key, load);
  }
  return load;
}

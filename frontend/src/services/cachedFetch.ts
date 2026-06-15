/**
 * cachedFetch — shared request deduplication + TTL cache.
 *
 * Problem: multiple components (`Dashboard`, `Contacts`, `Workspace`,
 * `ContextDrawer`) independently call expensive Gemini-backed endpoints
 * like `/relationship-score` and `/workspace`, causing duplicate in-flight
 * requests and 429 Too Many Requests errors.
 *
 * Solution: a simple in-memory cache keyed by URL with:
 *   - **In-flight dedup**: if a request for the same key is already in progress,
 *     return the same Promise instead of firing a second HTTP call.
 *   - **TTL cache**: once resolved, cache the result for `ttlMs` (default 5 min)
 *     so subsequent mounts/re-opens reuse the data.
 *   - **Invalidation**: `invalidate(key)` or `invalidateAll()` for post-write
 *     cache busting.
 */

type CacheEntry<T> = {
  data: T;
  ts: number;
};

const DEFAULT_TTL = 5 * 60 * 1000; // 5 minutes

const cache = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

/**
 * Execute `fetcher` with dedup + caching.
 *
 * @param key     unique cache key (typically the URL or endpoint + params)
 * @param fetcher async function that performs the actual HTTP request
 * @param ttlMs   time-to-live in ms (default 5 min)
 */
export function cachedFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlMs: number = DEFAULT_TTL
): Promise<T> {
  // 1. Return cached data if still fresh
  const cached = cache.get(key);
  if (cached && Date.now() - cached.ts < ttlMs) {
    return Promise.resolve(cached.data as T);
  }

  // 2. Return in-flight promise if one exists (dedup)
  const existing = inflight.get(key);
  if (existing) {
    return existing as Promise<T>;
  }

  // 3. Fire the actual request, cache on success
  const promise = fetcher()
    .then((data) => {
      cache.set(key, { data, ts: Date.now() });
      inflight.delete(key);
      return data;
    })
    .catch((err) => {
      inflight.delete(key);
      throw err;
    });

  inflight.set(key, promise);
  return promise;
}

/** Invalidate a single cache key. */
export function invalidate(key: string): void {
  cache.delete(key);
  // Don't cancel in-flight — let it finish but next call will refetch
}

/** Invalidate all entries whose key starts with `prefix`. */
export function invalidateByPrefix(prefix: string): void {
  for (const k of cache.keys()) {
    if (k.startsWith(prefix)) cache.delete(k);
  }
}

/** Invalidate everything. */
export function invalidateAll(): void {
  cache.clear();
}

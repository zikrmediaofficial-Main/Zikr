/**
 * What may be stored in the Worker's page cache, and for how long.
 *
 * `storable()` already refuses a response that is not a 200, that sets a cookie, or that varies on
 * one. This adds the case that cost the night of 22 December: a 200 that *reports a failure*.
 *
 * The chain, measured: the deploy purged the zone at 00:20:58Z, the warm step immediately requested
 * /videos, the origin answered 402, the page rendered its "unavailable" state with a 200, and the
 * Worker stored that for the page TTL. A correct purge appeared to do nothing, twice, because the
 * next request in the same minute rebuilt the same entry. A cached failure turns a transient origin
 * fault into a day-long outage that no fix to the read can undo.
 *
 * The first answer was to store nothing that carries the marker, which fixed the long lie and
 * created a second problem of the same family: during an outage a page that renders its card was
 * never stored at all, so every visitor to it paid a Worker invocation - the shape that produced
 * the 1102s the cache exists to prevent. The answer since 22 December is a short TTL instead of no
 * entry: a marked body is stored for a minute. A minute of "unavailable" after the origin returns
 * costs a reader almost nothing, and a minute of caching is the difference between one invocation
 * per colo per minute and one per visitor.
 *
 * A page cannot set a response header from a server component, and the Worker deliberately ignores
 * the app's cache-control - Next writes `no-store` on every dynamic route, so honouring it made the
 * cache inert (see the note on storable()). So the signal is a marker the page renders in its
 * failure branch and the Worker looks for in the body: explicit, invisible to a reader, and
 * impossible to emit by accident.
 */

/** The attribute a page renders when it is reporting a failure rather than content. */
export const UNAVAILABLE_RENDER_MARKER = "data-zikr-unavailable";

/**
 * How long a render that reports a failure may be stored.
 *
 * One minute: long enough that a colo under an outage serves one card per minute instead of one per
 * visitor, short enough that a reader who arrives after the origin recovers waits at most a minute
 * for the real page. It is deliberately not the page TTL - that is the whole point of having a
 * second number.
 */
export const UNAVAILABLE_TTL_SECONDS = 60;

/**
 * The query parameter that names the key a failure render is stored under.
 *
 * The card used to be written on the page's own key, which meant a failed origin read REPLACED a
 * good entry: a page stored for a day became a card for a minute, and the good copy was gone rather
 * than waiting behind it. Measured on 22 December - one 402 read of /videos overwrote an entry
 * carrying `public, max-age=86400`. A failure must never displace a good copy, so the card gets its
 * own key and the two never meet: the good entry keeps serving for its full TTL, and the card is
 * only ever read when there is no good entry to serve.
 *
 * `__zu` is short because it rides in the cache key on every stored card, and it is namespaced like
 * `__cv` (the version token) so it cannot collide with a query the site itself uses.
 */
export const UNAVAILABLE_KEY_PARAM = "__zu";

/** The key a render that reports a failure is stored under, derived from the page's own key. */
export function unavailableKeyFor(key: Request): Request {
  const url = new URL(key.url);
  url.searchParams.set(UNAVAILABLE_KEY_PARAM, "1");
  return new Request(url.toString(), { method: key.method });
}

/**
 * Read the page from the Worker's cache: the good entry first, and the card only if there is none.
 *
 * This is the read half of the split key. A card on its own key can never shadow a good page, and
 * a page with no good entry but a stored card answers from the card instead of paying a render per
 * visitor - which is the whole reason the card is stored at all.
 *
 * A cache that cannot be read is not a reason to fail a page: both reads are guarded, and the
 * caller falls through to the origin exactly as it would on a miss.
 */
export async function readStoredPage(
  cache: { match: (key: Request) => Promise<Response | undefined> },
  key: Request,
): Promise<Response | null> {
  try {
    const hit = await cache.match(key);
    if (hit) return hit;
  } catch {
    // A cache that cannot be read is not a reason to fail a page.
  }
  try {
    const card = await cache.match(unavailableKeyFor(key));
    if (card) return card;
  } catch {
    // Same.
  }
  return null;
}

export function reportsUnavailable(html: string): boolean {
  return html.includes(UNAVAILABLE_RENDER_MARKER);
}

/**
 * Store the page, unless it is a render that reports a failure.
 *
 * The body is read from a clone, so the response handed to the reader is untouched and still
 * streams; only the copy that was going to be stored pays for the read. A store that throws is
 * swallowed for the same reason it always was: a cache that cannot write must not fail a page.
 */
export async function storePageUnlessUnavailable(
  cache: {
    put: (key: Request, response: Response) => Promise<void>;
    delete?: (key: Request) => Promise<boolean>;
  },
  key: Request,
  response: Response,
  prepare: (response: Response, ttlSeconds?: number) => Response,
): Promise<"stored" | "stored-unavailable" | "skipped-unavailable"> {
  const probe = response.clone();
  let html = "";
  try {
    html = await probe.text();
  } catch {
    // A body that cannot be read is not evidence of a failure render, and it is also not worth
    // storing blind: leave the cache as it was.
    return "skipped-unavailable";
  }
  if (reportsUnavailable(html)) {
    // Stored on the card's own key, for a minute: it must not outlive the outage, it must not cost
    // a render per visitor, and - the reason the key is separate - it must not touch the page's
    // entry. Writing it here is the only place a failure render can go.
    await cache.put(unavailableKeyFor(key), prepare(response, UNAVAILABLE_TTL_SECONDS));
    return "stored-unavailable";
  }
  await cache.put(key, prepare(response));
  // A good page was just stored, so any card left from the outage is stale by definition. It would
  // expire on its own in a minute, but deleting it means a page whose TTL is shorter than a minute
  // cannot fall back to a card from the previous failure.
  try {
    await cache.delete?.(unavailableKeyFor(key));
  } catch {
    // A delete that fails leaves an entry that expires in a minute; it never fails the page.
  }
  return "stored";
}

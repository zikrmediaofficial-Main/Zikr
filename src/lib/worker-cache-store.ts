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
  cache: { put: (key: Request, response: Response) => Promise<void> },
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
    // Stored, but for a minute: the card must not outlive the outage, and it must not cost a
    // render per visitor either.
    await cache.put(key, prepare(response, UNAVAILABLE_TTL_SECONDS));
    return "stored-unavailable";
  }
  await cache.put(key, prepare(response));
  return "stored";
}

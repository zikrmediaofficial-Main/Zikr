/**
 * Whether a zone analytics row is a reader's request.
 *
 * The zone counts more than readers. Every `caches.default.match()` the Worker makes is logged as
 * its own request with `requestSource: edgeWorkerCacheAPI`, every Early Hints lookup as
 * `earlyHintsCache`, and every fetch the Worker makes to its own host as `edgeWorkerFetch`. They
 * are real requests and the zone is right to count them; they are just not requests a person made.
 *
 * This matters for any error rate, because the internal rows are the ones that fail: measured on
 * 2026-12-19 between 09:38Z and 10:11Z, the zone logged 359 x 504 and every one of them was an
 * edgeWorkerCacheAPI cache miss. A rate that counts them is a rate on our own cache plumbing.
 *
 * A user-agent exclusion cannot do this job. The warm announces itself as `zikr-warm/1.0`, but the
 * row that fails is the internal cache call it triggers, and that row carries no user agent at
 * all - so filtering on the agent removes the warm's own successful requests and leaves the
 * failures it caused behind.
 */
export function isReaderRequest(dimensions) {
  const source = dimensions?.requestSource;
  // Rows written before the dimension existed carry no source; those are client requests.
  if (!source) return true;
  return source === "eyeball";
}

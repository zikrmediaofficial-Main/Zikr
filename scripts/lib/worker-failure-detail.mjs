/**
 * What a 5xx on a page load actually was: the edge's resource limit, or the application.
 *
 * The burst path in load-check.mjs records the document body and the summary prints only the status
 * counts, so a failed deploy reads as `{"200":1,"503":2}` and nothing else. On 22 December 2026 that
 * was the whole record of a red deploy on /settings: two 503s, and no way to tell from the log
 * whether they were Cloudflare's 1102 - the Worker exceeding its CPU limit, which arrives as a 503
 * with a seventeen byte plain-text body - or the application's own 503. The detail-route path names
 * 1102 explicitly; the burst path never did.
 *
 * Those are different defects with different fixes: one is a CPU budget, the other is a code path
 * returning a failure. A record that cannot tell them apart sends the next person to the wrong one,
 * which is the same class of defect as an instrument that cannot tell "failed" from "could not run".
 *
 * So the classification lives here, once, and both the log line and the artifact carry its answer.
 */

const RESOURCE_LIMIT = /error code:\s*1102/i;
const WORKER_EXCEPTION = /error code:\s*1101|Worker threw exception/i;
const RATE_LIMIT = /error 1015|rate limited/i;

/**
 * Name a failed page load in one line: the status, what answered, and the body when it is short
 * enough to be the whole answer.
 */
export function describeWorkerFailure(record) {
  const status = typeof record?.status === "number" ? record.status : 0;
  const body = typeof record?.body === "string" ? record.body : "";
  const squashed = body.replace(/\s+/g, " ").trim();

  if (RESOURCE_LIMIT.test(body)) {
    return `${status} Cloudflare 1102: the Worker exceeded its CPU limit (the edge's own page, not ours)`;
  }
  if (WORKER_EXCEPTION.test(body)) {
    return `${status} Cloudflare 1101: the Worker threw an exception`;
  }
  if (RATE_LIMIT.test(body)) {
    return `${status} Cloudflare 1015: the zone rate-limited the runner, so this is not the site's answer`;
  }
  if (!squashed) {
    return `${status} with an empty body: the edge answered before the app could`;
  }
  const snippet = squashed.length > 120 ? `${squashed.slice(0, 120)}...` : squashed;
  return `${status} from the application: "${snippet}"`;
}

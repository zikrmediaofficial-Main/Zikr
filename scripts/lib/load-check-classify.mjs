const RATE_LIMIT_MARKERS = [
  "temporarily rate limited",
  "you are being rate limited",
  "error 1015",
];

/**
 * What a load-check response means, kept out of the browser script so it can be tested without one.
 *
 * The distinction that matters: an edge challenge says nothing about the Worker, so it can neither
 * fail the check nor pass it. A real problem from our own Worker fails it, challenges present or not.
 */
// Titles a challenge page uses. Cloudflare's interstitial is not an app failure and
// not a pass either: the run fails and names it.
export const CHALLENGE_TITLES = [
  "just a moment",
  "attention required",
  "checking your browser",
  "verify you are human",
  "access denied",
  // Block pages, not interstitials: the edge refuses before the Worker runs, and the body is
  // Cloudflare's document rather than ours. On 2026-12-16 nine routes came back like this to a
  // GitHub runner and the check called them app failures.
  "you have been blocked",
  "sorry, you have been blocked",
  "cf-error-details",
  "error 1020",
  "performance & security by cloudflare",
];

export function classify(record) {
  const haystack = `${record.title ?? ""}\n${record.body ?? ""}`.toLowerCase();
  const challenge = CHALLENGE_TITLES.some((marker) => haystack.includes(marker));
  if (record.status === null) return "unreachable";
  if (record.status === 429 || RATE_LIMIT_MARKERS.some((marker) => haystack.includes(marker))) return "throttled";
  if (record.status >= 500) return "worker";
  if (challenge) return "challenge";
  if (record.status >= 200 && record.status < 300) return "ok";
  if (record.status >= 300 && record.status < 400) return "redirected";
  return "edge";
}

export function exitCodeFor({ problems: realProblems, inconclusive: edgeNotes }) {
  if (realProblems.length > 0) return 1;
  if (edgeNotes.length > 0) return 0;
  return 0;
}

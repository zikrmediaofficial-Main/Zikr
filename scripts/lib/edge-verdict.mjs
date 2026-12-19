/**
 * What an answer from the live edge means, in one place, for every check that asks.
 *
 * Four scripts decide pass or fail by fetching the live site: the post-deploy load check, the
 * post-deploy guard, the static freshness check and the visible-text check. Cloudflare's bot rules
 * answer a scripted client with its own document - "Attention Required! | Cloudflare", "Just a
 * moment...", a 1020 block - and that document says nothing about the Worker behind it. Each script
 * used to decide that on its own, and each got it wrong differently:
 *
 *   - the load check called a challenge a page-load failure, and the rollback job undid a good
 *     deploy: 27bfb9a0 went back to d596a59c at 12:50Z on 2026-12-16 while the deploy run stayed green;
 *   - the guard accepted any status under 500 as healthy, so a 403 challenge passed silently;
 *   - the freshness check read one as "this page is stale" and failed the nightly;
 *   - the visible-text check read one as "this page has no text", which is the exact conclusion it
 *     exists to avoid drawing.
 *
 * The verdict is three-way, and the middle one is the whole point:
 *
 *   pass          the site answered (ok, redirected)
 *   fail          our Worker answered badly, or nothing answered (worker, unreachable, edge)
 *   inconclusive  the edge answered instead of the site (challenge, throttled) - it must not fail,
 *                 because a failure here rolls back a good deploy, and it must not read as a pass,
 *                 because then a real outage hides behind the same silence
 */

/** Our own zone rate limiter, not the site. Spending a check's budget on its 429 measures the limiter. */
const RATE_LIMIT_MARKERS = ["temporarily rate limited", "you are being rate limited", "error 1015"];

/** Titles the edge's own documents carry. Matched against the page title, never against a body alone. */
export const CHALLENGE_TITLES = [
  "just a moment",
  "attention required",
  "checking your browser",
  "verify you are human",
  "access denied",
  // Block pages rather than interstitials: the edge refuses before the Worker runs and the body is
  // Cloudflare's document, not ours.
  "you have been blocked",
  "sorry, you have been blocked",
  "cf-error-details",
  "error 1020",
  "performance & security by cloudflare",
];

/** Statuses the edge uses for its own documents, where a body marker alone is enough to believe it. */
const EDGE_DOCUMENT_STATUSES = new Set([403, 429, 503, 520, 1020]);

/** The page title, so a fetch-based check can classify without a browser to read one for it. */
export function titleOf(html) {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html ?? "");
  return match ? match[1].replace(/\s+/g, " ").trim() : "";
}

/**
 * One verdict for one response.
 *
 * Order matters twice. Throttling comes first because our own limiter's 429 must not be read as a
 * Worker failure. The edge's document comes before the 5xx rule because Cloudflare serves some
 * interstitials as 503 - the old order called those "worker" and failed the run over them. And the
 * title, not the body, is what identifies the edge on a 2xx: a page of ours that happens to contain
 * the words "access denied" is still our page.
 */
export function classify(record) {
  const status = record.status;
  if (status === null || status === undefined || status === 0) return "unreachable";
  const title = (record.title ?? "").toLowerCase();
  const body = (record.body ?? "").toLowerCase();
  if (status === 429 || RATE_LIMIT_MARKERS.some((marker) => body.includes(marker))) return "throttled";
  // Cloudflare says so itself on a mitigated request. That is better evidence than the page's
  // words, which change whenever the interstitial is restyled, so it is checked before them.
  if (String(record.mitigated ?? "").toLowerCase().includes("challenge")) return "challenge";
  if (CHALLENGE_TITLES.some((marker) => title.includes(marker))) return "challenge";
  if (EDGE_DOCUMENT_STATUSES.has(status) && CHALLENGE_TITLES.some((marker) => body.includes(marker))) {
    return "challenge";
  }
  if (status >= 500) return "worker";
  if (status >= 200 && status < 300) return "ok";
  if (status >= 300 && status < 400) return "redirected";
  return "edge";
}

/** Split a batch of responses into the three outcomes, so no caller re-invents the split. */
export function partition(records) {
  const failed = [];
  const challenged = [];
  const answered = [];
  for (const record of records) {
    const verdict = classify(record);
    const entry = { ...record, verdict };
    if (verdict === "challenge" || verdict === "throttled") challenged.push(entry);
    else if (verdict === "worker" || verdict === "unreachable" || verdict === "edge") failed.push(entry);
    else answered.push(entry);
  }
  return { failed, challenged, answered };
}

export function exitCodeFor({ problems: realProblems, inconclusive: edgeNotes, probeFailed = false }) {
  if (realProblems.length > 0) return 1;
  // A probe that is not exempt did not measure the site, and it did not fail to reach it either:
  // it reached Cloudflare's guard and was refused. That is a third outcome with its own code, so a
  // rollback condition can tell it apart from a site failure without parsing a sentence. On
  // 2026-12-16 a challenged run failed the job and the rollback undid a good deploy; the fix then
  // was to stop failing, which made an unmeasured run green. This is the other half: it fails, as
  // its own thing, and nothing that acts on a site failure acts on it.
  if (probeFailed) return PROBE_FAILURE_EXIT;
  if (edgeNotes.length > 0) return 0;
  return 0;
}

/**
 * Print the verdict and hand back the exit code.
 *
 * An inconclusive run exits 0 - it must not fail a deploy or page anyone - but it says so in a line
 * of its own and, in Actions, as a warning annotation, because a run that measured the edge instead
 * of the site is not a run that proved the site is fine.
 */
export function reportEdgeVerdict(label, { problems: realProblems, inconclusive: edgeNotes }, { rollback = false } = {}) {
  for (const problem of realProblems) console.error(`${label} FAILED: ${problem}`);
  if (realProblems.length > 0) return 1;
  if (edgeNotes.length > 0) {
    for (const note of edgeNotes) console.error(`${label} inconclusive: ${note}`);
    const tail = rollback ? " Nothing is rolled back on this result." : "";
    const line = `${label} INCONCLUSIVE: ${edgeNotes.length} request(s) were answered by the edge rather than by the site, so this run says nothing about the site.${tail}`;
    console.log(line);
    if (process.env.GITHUB_ACTIONS) console.log(`::warning::${line}`);
  }
  return 0;
}

/**
 * Which of the three sentences a load check is allowed to end on.
 *
 * It is a function rather than three if-blocks in the script so the rule can be tested: a run that
 * saw a challenge measured the edge, and must not be able to say "passed" even when every other
 * route answered. On 2026-12-16 a challenged run printed a pass while the rollback job undid a good
 * deploy behind it, which is why the sentence matters as much as the exit code.
 */
/** The exit code for "the probe itself is not exempt", distinct from a site failure (1). */
export const PROBE_FAILURE_EXIT = 3;

export function loadCheckVerdict({ problems = [], inconclusive = [], probeFailed = false } = {}) {
  if (problems.length > 0) return "failed";
  if (probeFailed) return "probe-failed";
  if (inconclusive.length > 0) return "inconclusive";
  return "passed";
}

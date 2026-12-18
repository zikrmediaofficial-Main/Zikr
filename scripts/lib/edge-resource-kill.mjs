/**
 * Which 5xx routes are Cloudflare's 1102 rather than an origin's own 503.
 *
 * The zone's analytics report both as 503. On 2026-12-17 that was the difference between five
 * /kids routes dying on the CPU line and "some route answered 503", and only opening the pages
 * said which. One live request per route, bounded by the caller, with the header the zone's
 * ruleset skips on.
 *
 * It lives here rather than in error-rate-report.mjs because that script queries the analytics
 * at import time, so nothing can load it in a test.
 */
const SITE = (process.env.STATIC_BASE_URL ?? "https://zikrmediaofficial.dpdns.org").replace(/\/$/, "");
const CI_TOKEN = process.env.ZIKR_CI_SMOKE_TOKEN ?? "";

export async function classifyLive(paths, fetchImpl = fetch) {
  const found = [];
  for (const path of paths) {
    try {
      const response = await fetchImpl(`${SITE}${path}`, {
        headers: CI_TOKEN ? { "x-zikr-ci-smoke": CI_TOKEN } : {},
        redirect: "follow",
        signal: AbortSignal.timeout(15_000),
      });
      const body = await response.text();
      if (/Error 1102|Worker exceeded resource limits/i.test(body)) {
        found.push({ path, status: response.status });
      }
    } catch {
      // A route that will not answer now is not evidence either way; the percentage already
      // counted it and this pass only names a cause.
    }
  }
  return found;
}

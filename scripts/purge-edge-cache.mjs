#!/usr/bin/env node
/**
 * Purge the edge cache after a deploy.
 *
 * The zone caches public pages at the edge, and under the option (a) rule that
 * TTL is a week. Nothing on the Worker can shorten it, so a deploy that does not
 * purge keeps serving the previous version until the TTL runs out. This step is
 * required for that reason, and it is deliberately loud: any answer other than
 * success exits non-zero and fails the deploy run.
 *
 * Why purge_everything rather than a URL list: the allowlist is hundreds of
 * routes across two locales and the free plan purges at most 30 URLs per call.
 * The cost is lower than it looks, because the prerendered pages are static
 * assets in the OpenNext output: after a purge they are refetched from the
 * assets binding without a Worker render. The routes that do render per request
 * are the force-dynamic ones, which the cache allowlist excludes.
 *
 * Usage: node scripts/purge-edge-cache.mjs [--dry-run] [--url <url> ...]
 *   --dry-run   print the request that would be sent, send nothing
 *   --url       purge only these URLs instead of everything (max 30, free plan)
 *
 * Environment: CLOUDFLARE_API_TOKEN (required), CLOUDFLARE_ZONE_ID (defaults to
 * the production zone), PURGE_BASE_URL (only used for the printed summary).
 */
const ZONE_ID = process.env.CLOUDFLARE_ZONE_ID ?? "0911e4e9448d31f2be1a206becf266c6";
const TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const dryRun = process.argv.includes("--dry-run");
const urls = process.argv.reduce((acc, arg, index, all) => (arg === "--url" && all[index + 1] ? [...acc, all[index + 1]] : acc), []);

if (!TOKEN && !dryRun) {
  console.error("purge-edge-cache: CLOUDFLARE_API_TOKEN is not set; refusing to report a purge that did not happen.");
  process.exit(1);
}
if (urls.length > 30) {
  console.error(`purge-edge-cache: ${urls.length} URLs given; the free plan purges at most 30 per call.`);
  process.exit(1);
}

const body = urls.length ? { files: urls } : { purge_everything: true };
const endpoint = `https://api.cloudflare.com/client/v4/zones/${ZONE_ID}/purge_cache`;

if (dryRun) {
  console.log(`[purge] dry run: POST ${endpoint}`);
  console.log(`[purge] dry run body: ${JSON.stringify(body)}`);
  process.exit(0);
}

async function purgeOnce() {
  const startedAt = Date.now();
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = null;
  }
  return {
    ok: response.ok && payload?.success === true,
    status: response.status,
    elapsed: Date.now() - startedAt,
    errors: payload?.errors ? JSON.stringify(payload.errors) : text.slice(0, 500),
  };
}

/**
 * A failed purge is the one failure that leaves the site serving the previous
 * version while the Worker serves the new one. A red run is not enough of a
 * record for that, so the same pattern the stall guard uses applies here: open
 * an issue, or comment on the open one, through this workflow's own token.
 */
async function recordFailure(attempts) {
  const repo = process.env.GITHUB_REPOSITORY;
  const token = process.env.GITHUB_TOKEN;
  if (!repo || !token) {
    console.error("[purge] no GITHUB_TOKEN/GITHUB_REPOSITORY: the failure could not be recorded as an issue.");
    return;
  }
  const api = (path, init = {}) =>
    fetch(`https://api.github.com${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(init.headers ?? {}),
      },
    });
  const title = "Edge cache purge failed after a deploy";
  const body = [
    "The deploy published a new Worker version but the edge cache purge did not succeed, so cached pages can keep serving the previous version until the TTL expires.",
    "",
    `- commit: ${process.env.GITHUB_SHA ?? "unknown"}`,
    `- run: ${process.env.GITHUB_SERVER_URL ?? "https://github.com"}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID ?? ""}`,
    `- zone: ${ZONE_ID}`,
    `- scope: ${urls.length ? `${urls.length} URL(s)` : "everything"}`,
    `- attempts: ${attempts}`,
    "",
    "The deploy is live and was not rolled back on purpose: rolling the code back does not clear the cache either. Purge the zone by hand, then close this issue.",
  ].join("\n");
  try {
    const listing = await api(`/repos/${repo}/issues?state=open&per_page=100&sort=created&direction=desc`).then(r => r.json());
    const existing = (listing ?? []).find(issue => issue.title === title && !issue.pull_request);
    if (existing) {
      await api(`/repos/${repo}/issues/${existing.number}/comments`, { method: "POST", body: JSON.stringify({ body }) });
      console.error(`[purge] recorded the failure on open issue #${existing.number}`);
    } else {
      const created = await api(`/repos/${repo}/issues`, { method: "POST", body: JSON.stringify({ title, body }) }).then(r => r.json());
      console.error(`[purge] opened issue #${created.number ?? "?"} for the failed purge`);
    }
  } catch (error) {
    console.error(`[purge] could not record the failure as an issue: ${error}`);
  }
}

const attempts = [];
let result = await purgeOnce();
attempts.push(result);
if (!result.ok) {
  console.error(`[purge] attempt 1 failed status=${result.status} after ${result.elapsed}ms: ${result.errors}`);
  await new Promise(resolve => setTimeout(resolve, 2000));
  result = await purgeOnce();
  attempts.push(result);
}

if (!result.ok) {
  console.error(`[purge] FAILED after ${attempts.length} attempts, last status=${result.status} after ${result.elapsed}ms: ${result.errors}`);
  await recordFailure(attempts.length);
  process.exit(1);
}

console.log(
  `[purge] ${urls.length ? `${urls.length} URL(s)` : "everything"} purged in ${result.elapsed}ms after ${attempts.length} attempt(s) (status ${result.status})`,
);

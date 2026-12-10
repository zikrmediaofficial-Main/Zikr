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

if (!response.ok || !payload?.success) {
  const errors = payload?.errors ? JSON.stringify(payload.errors) : text.slice(0, 500);
  console.error(`[purge] FAILED status=${response.status} after ${Date.now() - startedAt}ms: ${errors}`);
  process.exit(1);
}

console.log(
  `[purge] ${urls.length ? `${urls.length} URL(s)` : "everything"} purged in ${Date.now() - startedAt}ms (status ${response.status})`,
);

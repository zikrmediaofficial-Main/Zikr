#!/usr/bin/env node
/**
 * What the sitemap costs to serve, and whether it survives being asked four times at once.
 *
 * Measured on the served build 2026-12-16, before the cache: /sitemap.xml 4.01 s for 1.46 MB,
 * /sitemap-content/0.xml 1.72 s for 483 KB, /sitemap-index.xml 1.38 s for 256 B. Three concurrent
 * requests took the route to Cloudflare 1102 (Worker CPU exceeded) - and a crawler asks in parallel
 * by nature, so the single-request latency was never the interesting number.
 *
 * Usage: node scripts/check-sitemap-cost.mjs https://zikrmediaofficial.dpdns.org
 */
import "./ci-fetch-header.mjs"; // sends the CI header the canonical host skips on

const base = process.argv[2];
if (!base) {
  console.error("usage: node scripts/check-sitemap-cost.mjs <base-url>");
  process.exit(2);
}
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const paths = ["/sitemap.xml", "/sitemap-index.xml", "/sitemap-content/0.xml"];

async function timeOne(path) {
  const started = Date.now();
  const response = await fetch(new URL(path, base), { headers: { "user-agent": UA } });
  const body = await response.text();
  const ms = Date.now() - started;
  const cpu = /error code: (\d+)/.exec(body)?.[1] ?? null;
  return { path, status: response.status, bytes: body.length, ms, cpu };
}

console.log("one request each:");
for (const path of paths) {
  const r = await timeOne(path);
  console.log(`  ${String(r.status)}  ${String(r.ms).padStart(6)} ms  ${String(r.bytes).padStart(9)} B  ${r.path}${r.cpu ? `  (error code ${r.cpu})` : ""}`);
}

// The failure that matters: the same shard, four at once, which is what a crawler does.
console.log("four concurrent requests to /sitemap-content/0.xml:");
const concurrent = await Promise.all([0, 1, 2, 3].map(() => timeOne("/sitemap-content/0.xml")));
for (const r of concurrent) {
  console.log(`  ${String(r.status)}  ${String(r.ms).padStart(6)} ms  ${String(r.bytes).padStart(9)} B${r.cpu ? `  (error code ${r.cpu})` : ""}`);
}

const failed = concurrent.filter((r) => r.status !== 200);
if (failed.length > 0) {
  console.error(`\n${failed.length} of 4 concurrent requests failed. A crawler asking in parallel must not do this.`);
  process.exit(1);
}
console.log("\nall four concurrent requests answered 200");

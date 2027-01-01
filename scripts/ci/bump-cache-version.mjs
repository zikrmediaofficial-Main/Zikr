#!/usr/bin/env node
/**
 * Retire the Worker's page cache after a deploy.
 *
 * The Worker caches public content routes for 24 hours and keys each entry on the token in
 * public.content_cache_version (id 'public-pages'). A publish has always bumped that token
 * (scripts/ci/refresh-published-pages.mjs). A DEPLOY never did, so a code change shipped while
 * the Worker kept serving pages rendered by the previous code, under an unchanged token, until
 * the next publish or the entry's TTL. Measured on 2026-12-20: a missing film, a hidden film and
 * a non-public dua all answered 200 with an 82 KB page carrying `public, max-age=86400`, and the
 * deploy that fixed them could not retire those entries.
 *
 * This is the bump and nothing else. The deploy workflow calls it after the new Worker is live
 * and before it purges and warms the edge, and it waits past the 60 s memo in worker.ts
 * cacheVersion first: a purge and a warm inside that window read the old token and repopulate the
 * cache that was just retired.
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... node scripts/ci/bump-cache-version.mjs
 */
import { bumpCacheVersion, bumpD1CacheVersion } from "./refresh-published-pages.mjs";
import { decide, isRestriction } from "./restriction-hold.mjs";

// --hold-until is the same date every other restricted step carries. A bump that cannot happen
// because the project is restricted is not a deploy defect: since the cache key carries the build
// commit (worker.ts cacheToken), this build's pages are retired by the deploy itself. The row is
// what a PUBLISH reads, and publishes are restricted for the same fifteen days.
const holdIndex = process.argv.indexOf("--hold-until");
const holdUntil = holdIndex >= 0 ? (process.argv[holdIndex + 1] ?? "") : "";

const supabaseUrl = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

if (!supabaseUrl || !serviceKey) {
  console.error(
    "[cache-version] SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required: without them the Worker keeps serving pages rendered by the previous build until a publish or the TTL.",
  );
  process.exit(1);
}

try {
  const version = await bumpCacheVersion({ supabaseUrl, serviceKey });
  console.log(`[cache-version] Supabase public-pages -> ${version}`);
  const d1Version = await bumpD1CacheVersion(version);
  if (!d1Version || String(d1Version) !== String(version)) {
    throw new Error(
      `D1 cache-version mirror did not advance to ${version}; the Worker would keep reading stale page-cache keys.`,
    );
  }
  console.log(`[cache-version] D1 public-pages -> ${d1Version}`);
} catch (error) {
  // A bump that did not happen is the failure this script exists to make loud: a deploy that
  // reports success while the page cache still serves the previous build is the defect. The one
  // exception is the Supabase restriction, which is loud and held rather than red for fifteen days
  // - and it says what still retires the pages, so the reader is not left guessing.
  const message = error instanceof Error ? error.message : String(error);
  if (isRestriction(message)) {
    const verdict = decide({
      label: "PAGE CACHE ROW NOT BUMPED",
      reason:
        `The cache version row could not be bumped: ${message}. This build's pages are still retired on the Worker, ` +
        `because the cache key carries the build commit; the row is what a publish reads.`,
      required: true,
      today: new Date().toISOString().slice(0, 10),
      holdUntil,
    });
    console.error(`${verdict.annotation}${verdict.message}`);
    process.exit(verdict.exitCode);
  }
  console.error(`[cache-version] ${message}`);
  process.exit(1);
}

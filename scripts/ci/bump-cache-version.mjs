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
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/ci/bump-cache-version.mjs
 */
import { bumpCacheVersion } from "./refresh-published-pages.mjs";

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
  console.log(`[cache-version] public-pages -> ${version}`);
} catch (error) {
  // A bump that did not happen is the failure this script exists to make loud: a deploy that
  // reports success while the page cache still serves the previous build is the defect.
  console.error(`[cache-version] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

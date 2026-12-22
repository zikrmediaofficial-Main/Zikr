#!/usr/bin/env node
/**
 * Purge the edge for the pages a content write touched.
 *
 * A version bump retires the Worker's page cache. It does not reach the edge, and the edge holds a
 * public page for six hours. Measured on 2026-12-20: a row changed, the token bumped, and two
 * fetches 65 s apart both came back cf-cache-status HIT with no x-zikr-cache header - the Worker
 * never ran, so the bump could not have changed anything for a reader.
 *
 * So any write that changes what a page renders ends with this: bump, purge those paths, warm them.
 * Same three steps as a publish (#1433), with the paths handed in - not a purge of everything,
 * because that is a traffic spike and it retires pages nothing touched.
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... CACHE_PURGE_SECRET=... SITE_URL=... \
 *     node scripts/ci/purge-paths.mjs /videos /videos/a-slug /en/videos/a-slug
 */
import { defaultCacheRetirementDeps, retirePublicPaths } from "../../src/features/social/services/publish-cache-retirement.ts";

const paths = process.argv.slice(2).filter((p) => p.startsWith("/"));
if (!paths.length) {
  console.error("purge-paths: give at least one path, e.g. /videos");
  process.exit(1);
}
for (const name of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "CACHE_PURGE_SECRET"]) {
  if (!process.env[name]) {
    console.error(`purge-paths: ${name} is not set. Without it the bump happens and the edge keeps the page, which is worse than not running this.`);
    process.exit(1);
  }
}

try {
  const result = await retirePublicPaths(paths, defaultCacheRetirementDeps());
  console.log(`[purge-paths] version ${result.ok ? result.version : "?"}; purged ${paths.length}; warmed ${result.ok ? result.warmed : 0}`);
  if (result.ok && result.failed.length) {
    console.error(`::error::these paths were purged but did not warm: ${result.failed.join(", ")}`);
    process.exit(1);
  }
} catch (error) {
  console.error(`::error::${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

/**
 * Prerendered pages are served from the deployed static assets instead of being
 * rendered on the Worker for every request. No KV writes, so the free plan's
 * 1,000-writes-a-day limit (Cloudflare 10048) cannot empty the cache again.
 *
 * That cache is read-only: its `set` and `delete` only log an error. A stale
 * entry can therefore never be refreshed, so every revalidation the app attempts
 * is wasted work. Next re-renders the page (180-260ms of Worker CPU, measured)
 * and the result is discarded, then OpenNext queues the revalidation into a queue
 * this account does not have and the queue throws.
 *
 * Within a deployment the prerendered assets are immutable, so an entry read from
 * them is exactly as fresh as the deployment that wrote it. Reporting it that way
 * keeps the page a HIT, which is the only thing this cache can actually serve.
 * A publish therefore reaches the site on the next deploy, which is what the
 * publish watchdog already watches for.
 */
const deployVersionedStaticAssets = {
  name: "deploy-versioned-static-assets",
  async get(key: string, cacheType?: "cache" | "fetch") {
    const entry = await staticAssetsIncrementalCache.get(key, cacheType as never);
    if (!entry) return entry;
    return { ...entry, lastModified: Date.now() };
  },
  // Writes are dropped here rather than forwarded: the underlying cache is
  // read-only, so forwarding them can only produce an ERROR line per attempt
  // ("Failed to set to read-only cache") without storing anything. Dropping them
  // keeps the logs honest about what this deployment can actually persist.
  async set() {},
  async delete() {},
};

export default defineCloudflareConfig({
  incrementalCache: deployVersionedStaticAssets,
});

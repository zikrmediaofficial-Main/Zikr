import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

// Prerendered pages are served from the deployed static assets instead of being
// rendered on the Worker for every request. No KV writes, so the free plan's
// 1,000-writes-a-day limit (Cloudflare 10048) cannot empty the cache again.
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
});

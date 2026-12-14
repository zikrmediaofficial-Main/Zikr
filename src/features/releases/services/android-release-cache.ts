import "server-only";

import {
  getSelectedAndroidRelease,
  type GitHubRelease,
} from "./github-android-release";

/**
 * Cache key for the resolved Android release. It is an internal URL: the edge
 * cache is keyed by it and no route answers it, so it never reaches a browser.
 */
const RELEASE_CACHE_URL =
  "https://zikr.mediaofficial.dpdns.org/__internal/android-release-selection";

/** How long a cached selection is trusted without asking upstream again. */
export const FRESH_TTL_SECONDS = 300;

/** How long the last good selection is kept for upstream failures. */
export const KEEP_TTL_SECONDS = 86_400;

export type CachedSelection = {
  release: GitHubRelease | null;
  selectedAt: number;
};

/**
 * The collaborators the fallback rule needs. They are injected so the rule can
 * be tested without an edge cache, a network or a clock.
 */
export type ReleaseSelectionPorts = {
  read: () => Promise<CachedSelection | null>;
  write: (selection: CachedSelection) => Promise<void>;
  load: () => Promise<GitHubRelease | null>;
  now: () => number;
};

function getEdgeCache(): Cache | null {
  const runtimeCaches = (globalThis as { caches?: { default?: Cache } }).caches;
  return runtimeCaches?.default ?? null;
}

async function readCachedSelection(
  cache: Cache,
): Promise<CachedSelection | null> {
  try {
    const hit = await cache.match(RELEASE_CACHE_URL);
    if (!hit) return null;
    const parsed = (await hit.json()) as CachedSelection;
    if (!parsed || typeof parsed.selectedAt !== "number") return null;
    return parsed;
  } catch (error) {
    console.warn("[android release] cached selection unreadable:", error);
    return null;
  }
}

async function writeCachedSelection(
  cache: Cache,
  selection: CachedSelection,
): Promise<void> {
  try {
    await cache.put(
      RELEASE_CACHE_URL,
      new Response(JSON.stringify(selection), {
        headers: {
          "content-type": "application/json",
          "cache-control": `public, max-age=${KEEP_TTL_SECONDS}`,
        },
      }),
    );
  } catch (error) {
    console.warn("[android release] cached selection write failed:", error);
  }
}

/**
 * The fallback rule itself.
 *
 * A fresh cached selection answers without touching upstream. Otherwise the
 * upstream selection is loaded and cached. When that load fails, or reports no
 * release, the last selection that worked is served instead of an error, and
 * only when nothing has ever been cached does the failure reach the caller.
 */
export async function resolveReleaseSelectionWithFallback(
  ports: ReleaseSelectionPorts,
): Promise<GitHubRelease | null> {
  const cached = await ports.read();
  const ageSeconds = cached
    ? (ports.now() - cached.selectedAt) / 1000
    : Infinity;

  if (cached && ageSeconds < FRESH_TTL_SECONDS) {
    return cached.release;
  }

  try {
    const release = await ports.load();
    if (release) {
      await ports.write({ release, selectedAt: ports.now() });
      return release;
    }

    if (cached) {
      console.warn(
        "[android release] upstream returned no release; serving the last selection",
      );
      return cached.release;
    }

    return null;
  } catch (error) {
    if (cached) {
      console.error(
        "[android release] upstream lookup failed; serving the last selection:",
        error,
      );
      return cached.release;
    }
    throw error;
  }
}

/**
 * Resolves the Android release for the download and version endpoints, with a
 * cached selection behind it.
 *
 * Resolving reads the admin pin from Supabase and the release list from the
 * unauthenticated GitHub API. Either leg failing used to answer 503 on the one
 * path that exists to hand someone the app, so a transient upstream failure now
 * serves the last selection that worked instead of an error. The cache only
 * ever holds a release this deployment already served, so a pin still decides
 * which release that is; the worst case is that a pin changed during an
 * upstream outage takes up to five minutes to be honoured.
 */
export async function getSelectedAndroidReleaseWithFallback(): Promise<GitHubRelease | null> {
  const cache = getEdgeCache();
  return resolveReleaseSelectionWithFallback({
    read: () => (cache ? readCachedSelection(cache) : Promise.resolve(null)),
    write: selection =>
      cache ? writeCachedSelection(cache, selection) : Promise.resolve(),
    load: getSelectedAndroidRelease,
    now: () => Date.now(),
  });
}

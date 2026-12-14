import assert from "node:assert/strict";

/**
 * Behavioural contract for the Android release fallback.
 *
 * The endpoints must not answer 503 because an upstream lookup failed, but the
 * fallback must never invent a release: it can only serve a selection this
 * deployment already resolved. These tests drive the rule with fakes so they
 * fail if the fallback is removed, if it serves something never cached, or if
 * it swallows the failure when there is nothing to fall back to.
 */

type Release = { tag_name?: string };

const {
  resolveReleaseSelectionWithFallback,
  FRESH_TTL_SECONDS,
} = (await import(
  "../../src/features/releases/services/android-release-cache"
)) as {
  resolveReleaseSelectionWithFallback: (ports: {
    read: () => Promise<{ release: Release | null; selectedAt: number } | null>;
    write: (selection: { release: Release | null; selectedAt: number }) => Promise<void>;
    load: () => Promise<Release | null>;
    now: () => number;
  }) => Promise<Release | null>;
  FRESH_TTL_SECONDS: number;
};

const NOW = Date.UTC(2026, 11, 10, 19, 0, 0);
const cachedRelease: Release = { tag_name: "android-v1.1.21-new-identity" };
const newerRelease: Release = { tag_name: "android-v1.2.0" };

function ports(options: {
  cached?: { release: Release | null; selectedAt: number } | null;
  load?: () => Promise<Release | null>;
}) {
  const writes: Array<{ release: Release | null; selectedAt: number }> = [];
  let loads = 0;
  return {
    writes,
    get loads() {
      return loads;
    },
    value: {
      read: async () => options.cached ?? null,
      write: async (selection: { release: Release | null; selectedAt: number }) => {
        writes.push(selection);
      },
      load: async () => {
        loads += 1;
        return options.load ? options.load() : null;
      },
      now: () => NOW,
    },
  };
}

// A fresh cached selection answers without touching upstream at all.
{
  const p = ports({
    cached: { release: cachedRelease, selectedAt: NOW - 10_000 },
    load: async () => newerRelease,
  });
  const result = await resolveReleaseSelectionWithFallback(p.value);
  assert.equal(result, cachedRelease, "a fresh cached selection must be served");
  assert.equal(p.loads, 0, "a fresh cached selection must not call upstream");
}

// The cache is only trusted for FRESH_TTL_SECONDS; past that, upstream decides.
{
  const p = ports({
    cached: {
      release: cachedRelease,
      selectedAt: NOW - (FRESH_TTL_SECONDS + 1) * 1000,
    },
    load: async () => newerRelease,
  });
  const result = await resolveReleaseSelectionWithFallback(p.value);
  assert.equal(result, newerRelease, "a stale selection must be replaced");
  assert.equal(p.loads, 1);
  assert.deepEqual(
    p.writes,
    [{ release: newerRelease, selectedAt: NOW }],
    "the new selection must be cached with the current time",
  );
}

// Upstream throwing must serve the last selection, not surface the error.
{
  const p = ports({
    cached: {
      release: cachedRelease,
      selectedAt: NOW - (FRESH_TTL_SECONDS + 60) * 1000,
    },
    load: async () => {
      throw new Error("GitHub Android release lookup failed: HTTP 403");
    },
  });
  const result = await resolveReleaseSelectionWithFallback(p.value);
  assert.equal(
    result,
    cachedRelease,
    "a failed upstream lookup must serve the last selection",
  );
  assert.equal(p.writes.length, 0, "a failed lookup must not overwrite the cache");
}

// Upstream reporting no release must also fall back rather than 503.
{
  const p = ports({
    cached: {
      release: cachedRelease,
      selectedAt: NOW - (FRESH_TTL_SECONDS + 60) * 1000,
    },
    load: async () => null,
  });
  const result = await resolveReleaseSelectionWithFallback(p.value);
  assert.equal(
    result,
    cachedRelease,
    "an empty upstream result must serve the last selection",
  );
}

// With nothing cached, the failure must reach the caller: no invented release.
{
  const p = ports({
    cached: null,
    load: async () => {
      throw new Error("GitHub Android release lookup failed: HTTP 403");
    },
  });
  await assert.rejects(
    () => resolveReleaseSelectionWithFallback(p.value),
    /GitHub Android release lookup failed/,
    "with no cached selection the upstream failure must surface",
  );
}

// With nothing cached and no release published, the answer stays null.
{
  const p = ports({ cached: null, load: async () => null });
  const result = await resolveReleaseSelectionWithFallback(p.value);
  assert.equal(result, null, "no cached selection and no release stays null");
}

// A cache miss is a local miss: the rule may reach upstream only through the injected
// loader. If someone ever reaches the network from inside the rule instead — a `fetch` on the
// cache key, which is not a URL anything answers — this goes red.
{
  const originalFetch = globalThis.fetch;
  let networkCalls = 0;
  globalThis.fetch = (() => {
    networkCalls += 1;
    throw new Error("the release rule must not make a network request");
  }) as typeof fetch;
  try {
    const p = ports({ cached: null, load: async () => cachedRelease });
    const result = await resolveReleaseSelectionWithFallback(p.value);
    assert.equal(result, cachedRelease, "a miss must be filled by the injected loader");
    assert.equal(networkCalls, 0, "a cache miss must not make a network request");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

// The cache key must be a URL this Worker serves. A key on a host we do not serve is not a
// local lookup: the edge resolves it over the network. Measured on 2026-12-14, a key on
// `zikr.mediaofficial.dpdns.org` — a name with no DNS record — produced 633 edge requests in
// two days and 163 timeouts at 504 for a page no route answers.
{
  const { RELEASE_CACHE_URL } = (await import(
    "../../src/features/releases/services/android-release-cache"
  )) as { RELEASE_CACHE_URL: string };
  const { DEFAULT_ALLOWED_HOSTS } = await import("../../src/lib/host-guard");
  const key = new URL(RELEASE_CACHE_URL);
  assert.ok(
    (DEFAULT_ALLOWED_HOSTS as readonly string[]).includes(key.hostname),
    `the cache key must be on a host this Worker serves, got ${key.hostname}`,
  );
  assert.ok(
    key.pathname.startsWith("/__internal/"),
    `the cache key must stay under /__internal/, got ${key.pathname}`,
  );
}

console.log("Android release fallback contract passed.");

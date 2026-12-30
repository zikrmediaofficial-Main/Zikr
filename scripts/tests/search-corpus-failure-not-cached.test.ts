// A search that could not read its corpus is not a search that found nothing, and only the second
// one may be cached.
//
// The 16b2945e deploy failed its own search assertion at 05:37Z on three attempts five seconds
// apart. The route answered 200 with an empty array from a cold isolate whose corpus load had
// failed, stored that array in its per-isolate Map for sixty seconds, and served the other two
// attempts the same empty answer with the same x-zikr-search-source header a real answer carries.
// Nothing in the response said which of the two states the reader was in, so nothing downstream -
// the deploy assertion, the reader, the cache - could tell them apart.
//
// This drives the real route handler, because the route is where the decision lives and where the
// cache is:
//
//   1. a corpus that cannot be loaded answers 503, no-store, x-zikr-search-source: unavailable;
//   2. that answer is not cached, so the next request retries the sources instead of replaying it;
//   3. it is not sticky either: when the corpus can be read again, the same query answers;
//   4. a query that genuinely matches nothing is still a 200 with an empty array, still labelled
//      local, and still cached - the behaviour it had, which this change must not take away.
//
// Run with: node --conditions=react-server --import tsx scripts/tests/search-corpus-failure-not-cached.test.ts

import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

process.env.NEXT_PUBLIC_SUPABASE_URL ??= "https://example.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "test-anon-key";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

// Every read that could answer fails, which is the state the deploy was in: not one broken source,
// but a request whose sources are all gone. The count is kept because "retried" and "replayed" are
// the two behaviours this test has to tell apart.
let fetchCalls = 0;
globalThis.fetch = (async () => {
  fetchCalls += 1;
  throw new Error("stubbed: no source can answer");
}) as typeof fetch;

const { NextRequest } = await import("next/server");
const { GET } = await import("../../src/app/api/search/route");
const { resetIndexBreaker } = await import("../../src/features/search/services/search");

const search = (query: string) =>
  GET(new NextRequest(`https://zikrmediaofficial.dpdns.org/api/search?q=${encodeURIComponent(query)}`));

// ── 1. The corpus cannot be loaded ───────────────────────────────────────────────────────────
// The Worker has no filesystem: its corpus read is an ASSETS subrequest, and the corpus is memoised
// only after a successful load. An empty working directory is the closest this test can get to an
// isolate whose asset fetch failed - the disk read finds nothing, and there is no binding behind it.
process.chdir(mkdtempSync(join(tmpdir(), "zikr-no-corpus-")));
resetIndexBreaker();
const unreadable = await search("الصبر");
assert.equal(
  unreadable.status,
  503,
  "a search that could not read its corpus must not answer 200: an empty 200 is what a query with no matches answers",
);
assert.equal(unreadable.headers.get("x-zikr-search-source"), "unavailable", "and it names its state in the header the page and the Worker already read");
assert.equal(unreadable.headers.get("cache-control"), "no-store", "nothing may hold it");
const unreadableBody = await unreadable.json();
assert.ok(!Array.isArray(unreadableBody), "the body is not an array, so a client that reads an array cannot mistake it for results");

// ── 2. It is not cached ──────────────────────────────────────────────────────────────────────
// The breaker's thirty-second window is a different memory from the route's sixty-second Map, and
// it would hide the difference this step measures: with the window open, the index read is skipped
// and nothing is fetched. Clear it, so "did the route answer from its own cache?" is answered by
// whether the sources were consulted at all.
resetIndexBreaker();
const beforeRetry = fetchCalls;
const retried = await search("الصبر");
assert.equal(retried.status, 503, "a second identical request inside the cache window must not become a cached 200");
assert.ok(
  fetchCalls > beforeRetry,
  "and it must have tried the sources again: a cached answer would have returned without a single request",
);

// ── 3. It is not sticky ──────────────────────────────────────────────────────────────────────
process.chdir(repoRoot);
resetIndexBreaker();
const recovered = await search("الصبر");
assert.equal(recovered.status, 200, "once the corpus can be read, the same query answers: the failure was never remembered");
assert.notEqual(recovered.headers.get("x-zikr-search-source"), "unavailable", "and it is no longer the unavailable state");

// ── 4. A genuine no-match is still an ordinary empty answer ──────────────────────────────────
const noMatchQuery = "زززززززززز";
const noMatch = await search(noMatchQuery);
assert.equal(noMatch.status, 200, "a query nothing matches is still a 200");
assert.deepEqual(await noMatch.json(), [], "with an empty array");
assert.equal(noMatch.headers.get("x-zikr-search-source"), "local", "labelled as the local answer it is");
assert.match(noMatch.headers.get("cache-control") ?? "", /public/, "and cacheable, as it always was");

const beforeCached = fetchCalls;
const cached = await search(noMatchQuery);
assert.equal(cached.status, 200);
assert.deepEqual(await cached.json(), []);
assert.equal(fetchCalls, beforeCached, "the empty answer is served from the cache; only the unreadable state refuses to be");

console.log(
  "search-corpus-failure-not-cached: ok (an unreadable corpus answers 503 no-store and is neither cached nor sticky; a genuine no-match is still a cached empty 200)",
);

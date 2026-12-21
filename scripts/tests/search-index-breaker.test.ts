// The breaker, proved both ways: a remembered failure skips the index read, and a clean run makes it.
//
// A breaker that silently never trips looks exactly like a breaker that works, so this asserts the
// count of calls to the search RPC rather than the shape of the code. The Supabase client is stubbed
// at fetch: every request to search_public_content is counted and refused, which is the state the
// restriction creates.
//
// Run with: node --conditions=react-server --import tsx scripts/tests/search-index-breaker.test.ts

import assert from "node:assert/strict";

process.env.NEXT_PUBLIC_SUPABASE_URL ??= "https://example.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "test-anon-key";

const rpcCalls: string[] = [];
const quranCalls: string[] = [];
const realFetch = globalThis.fetch;

globalThis.fetch = (async (input: any, init?: any) => {
  const url = typeof input === "string" ? input : String(input?.url ?? input);
  if (url.includes("search_public_content")) {
    rpcCalls.push(url);
    throw new Error("stubbed: the index cannot answer");
  }
  if (url.includes("quran_ayahs")) {
    quranCalls.push(url);
    throw new Error("stubbed: the database cannot answer");
  }
  // Everything else (the Quran's own local read, any other service) is left to fail quietly: this
  // test is about which reads are attempted, not about what they return.
  return new Response("[]", { status: 503, headers: { "content-type": "application/json" } });
}) as typeof fetch;

const { searchPage, resetIndexBreaker } = await import("../../src/features/search/services/search.ts");

function rpcCount(): number {
  return rpcCalls.length;
}

// 1. A clean run attempts the read exactly once and falls back.
resetIndexBreaker();
const first = await searchPage("صلاة", "ar");
assert.equal(rpcCount(), 1, "the first search must attempt the index read");
assert.equal(first.local, true, "and must answer from the local corpus when the read fails");
// The Quran branch issues more than one request per search (two folds and a plain match), so the
// count after the first search is the baseline rather than a literal.
const quranAfterFirst = quranCalls.length;
assert.ok(quranAfterFirst > 0, "the first search must attempt the Quran read too");

// 2. The next search inside the window does not attempt it again.
const before = rpcCount();
const second = await searchPage("الصبر", "ar");
assert.equal(rpcCount(), before, "a remembered failure must not attempt the read again");
assert.equal(second.local, true, "and must still answer from the local corpus");

// 3. A third one, same window, still nothing.
const beforeThird = rpcCount();
await searchPage("الصدق", "ar");
assert.equal(rpcCount(), beforeThird, "the window covers more than one query");

// 3b. The Quran's own verse search reads the same database, and the same condition stops it. Two
//     reads that cannot succeed is the cost this was meant to remove, so both must be skipped.
assert.equal(quranCalls.length, quranAfterFirst, "the Quran read is skipped with the index");

// 4. Clearing the breaker makes the next search attempt the read again - which is what happens when
//    the window expires and the database might be back.
resetIndexBreaker();
await searchPage("الرحمة", "ar");
assert.equal(rpcCount(), beforeThird + 1, "after the window the read is attempted again");
assert.equal(quranCalls.length, quranAfterFirst * 2, "and so is the Quran read");

// 5. The flag: a deployment that says the database is not there attempts neither read.
process.env.SEARCH_INDEX_DISABLED = "true";
resetIndexBreaker();
const flagged = await searchPage("النور", "ar");
assert.equal(rpcCount(), beforeThird + 1, "the flag must skip the index read");
assert.equal(quranCalls.length, quranAfterFirst * 2, "and the Quran read with it");
assert.equal(flagged.local, true, "and still answer from the local corpus");
delete process.env.SEARCH_INDEX_DISABLED;

globalThis.fetch = realFetch;

console.log(
  `search-index-breaker: ${rpcCalls.length} index reads attempted across 4 searches, ` +
    "one per window rather than one per query; Quran reads " +
    `${quranCalls.length} across the same searches`,
);

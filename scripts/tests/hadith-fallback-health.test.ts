/**
 * A fallback that fires silently will fire forever.
 *
 * /hadith/abudawud?page=1 was served from the bundled snapshot on 2026-12-14 and nothing said
 * so except a wrong number in the header. The cause was a listing query that took 1,331ms
 * because nothing indexed (book_id, published, hadith_sort, hadith_number); with the index it
 * takes 27ms. A slow read was quietly becoming a content problem.
 *
 * These assertions hold the three things that make that visible instead of silent: the
 * fallback is counted where it happens, the health surface reports it, and the index the
 * measurement used is in the repository rather than only in the live database.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  hadithFallbackHealth,
  recordHadithSnapshotFallback,
  resetHadithFallbackHealth,
} from "../../src/features/hadith/services/hadith-fallback-health";

resetHadithFallbackHealth();
const initial = hadithFallbackHealth();
assert.equal(initial.snapshotFallbacks, 0, "the fallback counter starts clean");
assert.equal(initial.lastSnapshotFallback, null, "there is no last fallback on a fresh counter");
assert.equal(initial.attempts, 0, "there are no measured attempts on a fresh counter");

recordHadithSnapshotFallback("abudawud", "database read failed; served the bundled snapshot");
const afterOne = hadithFallbackHealth();
assert.equal(afterOne.snapshotFallbacks, 1, "a fallback is counted");
assert.equal(afterOne.lastSnapshotFallback?.book, "abudawud", "the last fallback names the book");
assert.match(String(afterOne.lastSnapshotFallback?.reason), /database read failed/, "the last fallback says why");
assert.ok(
  Number.isFinite(Date.parse(String(afterOne.lastSnapshotFallback?.at))),
  "the last fallback carries a real timestamp, so a stale one is recognisable",
);

recordHadithSnapshotFallback("muslim", "database read failed; served the bundled snapshot");
assert.equal(hadithFallbackHealth().snapshotFallbacks, 2, "the count accumulates");
assert.equal(hadithFallbackHealth().lastSnapshotFallback?.book, "muslim", "the last fallback is the last one");
resetHadithFallbackHealth();
assert.equal(hadithFallbackHealth().snapshotFallbacks, 0, "the counter can be cleared for a test");

// The wiring: recorded where it happens, reported where it is read, and the index exists in
// the repository as well as in the database.
const service = readFileSync("src/features/hadith/services/hadith.ts", "utf8");
assert.match(service, /recordHadithSnapshotFallback\(/, "the snapshot path must record the fallback where it happens");
const health = readFileSync("src/app/api/health/route.ts", "utf8");
assert.match(health, /hadithFallback: \{ \.\.\.hadithFallbackHealth\(\)/, "the health surface must report the fallback count");
assert.match(health, /scope: "this isolate only"/, "and must say that the count is one isolate's, not the site's");

// The Worker answers /api/health itself so a poll costs no render (see worker.ts). This is a
// source-text guard, not a behavioural proof: it says the two surfaces exist and agree on the shape,
// and the proof that the Worker answers without rendering is the deployed route's own response.
const worker = readFileSync("worker.ts", "utf8");
assert.match(worker, /hadithFallback: \{ \.\.\.hadithFallbackHealth\(\)/, "the Worker's health body must carry the same field");
assert.match(worker, /scope: "this isolate only"/, "and the same scope label");
const healthBranch = worker.indexOf('url.pathname === HEALTH_PATH');
const openNextCall = worker.indexOf("openNextWorker as { fetch: ExportedHandlerFetchHandler }).fetch(request");
assert.ok(healthBranch > 0 && openNextCall > healthBranch, "the health branch must come before the OpenNext call");
const migration = readFileSync("supabase/migrations/20261214030000_hadith_book_listing_index.sql", "utf8");
assert.match(
  migration,
  /create index if not exists hadiths_book_published_sort_idx\s+on hadiths \(book_id, hadith_sort, hadith_number\)\s+where published = true/,
  "the index the measurement used must be in the repository, not only in the live database",
);

console.log("Hadith fallback health checks passed: the fallback is counted, reported on the health surface, and the index behind the slow read is in the repository.");

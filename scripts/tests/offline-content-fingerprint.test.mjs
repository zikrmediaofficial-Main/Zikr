/**
 * The change predicate: it may only skip a walk when the content really is unchanged, and a read it
 * could not complete must never look like "unchanged".
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  computeContentFingerprint,
  describeFingerprintDecision,
  fingerprintMatches,
  fingerprintTargets,
} from "../lib/offline-content-fingerprint.mjs";

const targets = fingerprintTargets([
  ["ayahs", "quran_ayahs", "select=*", "published=eq.true", "order=surah_id.asc"],
  ["hadith", "hadiths", "select=id,text_ar", "published=eq.true", "order=id.asc"],
]);
assert.equal(targets.length, 2);
assert.deepEqual(targets[0].filters, ["published=eq.true"], "select and order are not predicates and must not be sent");

/** A stand-in for PostgREST: counts per table, newest updated_at per table, and a failure switch. */
function stubFetch(counts, newest, { failTable = null } = {}) {
  globalThis.fetch = async (url, init) => {
    const table = String(url).split("/rest/v1/")[1].split("?")[0];
    if (table === failTable) return { ok: false, status: 500, text: async () => "boom" };
    if (init?.method === "HEAD") {
      return { ok: true, status: 200, headers: { get: () => `0-0/${counts[table]}` } };
    }
    return { ok: true, status: 200, json: async () => [{ updated_at: newest[table] }] };
  };
}

stubFetch({ quran_ayahs: 6236, hadiths: 12097 }, { quran_ayahs: "2026-12-19T10:00:00Z", hadiths: "2026-12-19T09:00:00Z" });
const first = await computeContentFingerprint({ supabaseUrl: "https://example.test", apiKey: "k", targets });
assert.equal(first.complete, true);
assert.equal(first.perTable.ayahs.count, 6236);

// The same content produces the same digest, which is the whole basis for skipping.
stubFetch({ quran_ayahs: 6236, hadiths: 12097 }, { quran_ayahs: "2026-12-19T10:00:00Z", hadiths: "2026-12-19T09:00:00Z" });
const same = await computeContentFingerprint({ supabaseUrl: "https://example.test", apiKey: "k", targets });
assert.equal(same.digest, first.digest, "identical counts and newest rows must produce an identical digest");
assert.equal(fingerprintMatches(first, same), true);

// One new row is a change.
stubFetch({ quran_ayahs: 6237, hadiths: 12097 }, { quran_ayahs: "2026-12-19T11:00:00Z", hadiths: "2026-12-19T09:00:00Z" });
const changed = await computeContentFingerprint({ supabaseUrl: "https://example.test", apiKey: "k", targets });
assert.notEqual(changed.digest, first.digest);
assert.equal(fingerprintMatches(first, changed), false);

// A read that failed is not "unchanged": incomplete must never match.
stubFetch({ quran_ayahs: 6236, hadiths: 12097 }, { quran_ayahs: "2026-12-19T10:00:00Z", hadiths: "2026-12-19T09:00:00Z" }, { failTable: "hadiths" });
const broken = await computeContentFingerprint({ supabaseUrl: "https://example.test", apiKey: "k", targets });
assert.equal(broken.complete, false);
assert.equal(fingerprintMatches(first, broken), false, "an incomplete fingerprint must never equal a stored one");

// A stored fingerprint with no digest matches nothing, so an older manifest cannot silence the walk.
assert.equal(fingerprintMatches({}, same), false);
assert.equal(fingerprintMatches(undefined, same), false);

// The decision is spoken out loud, both ways.
assert.match(describeFingerprintDecision({ matched: true, previousFingerprint: first, currentFingerprint: same }), /SKIPPED/);
assert.match(describeFingerprintDecision({ matched: false, previousFingerprint: first, currentFingerprint: changed }), /WALKING/);

// And the exporter asks before it walks, and records what it compared.
const exporter = readFileSync("scripts/export-offline-content.mjs", "utf8");
const predicateAt = exporter.indexOf("const fingerprintMatched");
const walkAt = exporter.indexOf("const exported = [];");
assert.ok(predicateAt > 0 && walkAt > predicateAt, "the predicate must run before the walk");
assert.ok(exporter.includes("contentFingerprint: currentFingerprint"), "the manifest must carry the fingerprint the next run compares against");
assert.ok(exporter.includes("process.argv.includes('--force')"), "--force must exist for a run that needs to repair the files");

console.log("offline-content-fingerprint: ok — skip only on a complete match, and every decision is printed");

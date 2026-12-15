import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync("src/features/hadith/services/hadith.ts", "utf8");

// The external hadith API is a fallback, never the source of truth. safeApiFetch defaults to a
// 10s timeout with two retries, which is up to 30 seconds on a request path: on 15 Dec the hadith
// family produced 53 edge 504s and 31 client-closed 499s in one hour while every cached page
// answered in single-digit milliseconds. One attempt, five seconds.
assert.match(
  source,
  /const EXTERNAL_FALLBACK_BUDGET = \{ timeout: 5000, retries: 0 \} as const;/,
);

// Every call to the external API carries that budget. A new call without it fails here rather
// than on the next pressure window.
const externalCalls = source.match(/safeApiFetch</g) ?? [];
const boundedCalls = source.match(/EXTERNAL_FALLBACK_BUDGET,/g) ?? [];
assert.ok(externalCalls.length > 0, "the hadith service still calls the external API");
assert.equal(
  boundedCalls.length,
  externalCalls.length,
  "every safeApiFetch in the hadith service passes EXTERNAL_FALLBACK_BUDGET",
);

// A book the bundled snapshot knows about is served from the copy, not from the network: the
// last page the copy holds is served instead of climbing a retry ladder for a page it does not.
assert.match(source, /async function getOfflineHadithBookPageForFallback\(/);
assert.match(source, /const result = getOfflineHadithRowsForBook\(snapshot, slug\);/);
assert.match(source, /const lastPage = Math\.max\(1, Math\.ceil\(result\.rows\.length \/ safeLimit\)\);/);
assert.match(source, /return getOfflineHadithBookPage\(slug, lastPage, limit, locale\);/);

// And the snapshot is tried before the external call at both fallback sites.
const snapshotSites = source.split("getOfflineHadithBookPageForFallback(clean, page, limit, locale)").length - 1;
assert.equal(snapshotSites, 2, "both fallback sites go through the snapshot first");
const firstSnapshot = source.indexOf("getOfflineHadithBookPageForFallback(clean, page, limit, locale)");
const externalCall = source.indexOf("const remoteLocalized = await getUmmahBook(clean, page, limit, locale);");
assert.ok(firstSnapshot > -1 && externalCall > firstSnapshot, "the snapshot is tried before the external API");

console.log("hadith-external-fallback-budget: ok");

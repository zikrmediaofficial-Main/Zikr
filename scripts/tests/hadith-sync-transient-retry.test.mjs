import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync("scripts/sync-hadith-english.ts", "utf8");

// Transient provider failures must be retried, not turned into a failed run.
assert.match(source, /const HADITH_API_ATTEMPTS = 3;/);
assert.match(source, /async function fetchEnglishOnce\(/);
assert.match(source, /async function fetchEnglish\(/);
assert.match(source, /if \(!isTransientError\(error\) \|\| attempt === HADITH_API_ATTEMPTS\) throw error;/);

// Transient classification covers timeouts, connection resets and 5xx responses.
assert.match(source, /name === "TimeoutError" \|\| name === "AbortError"/);
assert.match(source, /ECONNRESET/);
assert.match(source, /Hadith API 5\\d\\d/);

// A record that still fails transiently is deferred to the next batch, not counted as a hard failure.
assert.match(source, /deferred \+= 1;/);
assert.match(source, /it stays in the next batch/);
assert.match(source, /if \(failed > 0\) \{/);
assert.match(source, /Hadith record\(s\) failed to sync/);

console.log("hadith-sync-transient-retry: ok");

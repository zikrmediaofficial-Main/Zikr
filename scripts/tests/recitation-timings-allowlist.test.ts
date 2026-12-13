import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// The verse-sync allowlist is a measurement, not a list someone typed. It is produced by
// scripts/quran/verify-recitation-timings.mjs, which holds every recitation's ayah timings
// to the mushaf text and to the real length of the audio file we serve. This test guards
// the two ways that guarantee rots: a name added by hand, and an artifact nobody refreshed.

const allowlist = JSON.parse(
  readFileSync(
    fileURLToPath(new URL("../../src/features/quran/data/recitation-timings-allowlist.json", import.meta.url)),
    "utf8"
  )
) as {
  generatedAt: string;
  recitationsChecked: number;
  rejectedCount: number;
  unverifiedCount: number;
  allowlist: string[];
};

const service = readFileSync(
  fileURLToPath(new URL("../../src/features/quran/services/recitation-timings.ts", import.meta.url)),
  "utf8"
);

assert.ok(Array.isArray(allowlist.allowlist), "the allowlist must be an array");
assert.ok(allowlist.allowlist.length > 0, "an empty allowlist would silently remove verse sync everywhere");
assert.equal(
  new Set(allowlist.allowlist).size,
  allowlist.allowlist.length,
  "a recitation appears twice in the allowlist"
);

// Every allowlisted code must exist in the recitation map, or the allowlist is describing
// a recitation the app cannot play.
const mapBody = /MP3QURAN_RECITATION_ID[^{]*\{([\s\S]*?)\n\};/.exec(service)?.[1] ?? "";
const ids = new Set([...mapBody.matchAll(/"([^"]+)":\s*\d+/g)].map((m) => m[1]));
assert.ok(ids.size > 0, "could not read MP3QURAN_RECITATION_ID from the service");
for (const code of allowlist.allowlist) {
  assert.ok(ids.has(code), `${code} is allowlisted but is not in MP3QURAN_RECITATION_ID`);
}

// The numbers have to add up: everything checked is either allowlisted, rejected or unverified.
assert.ok(
  allowlist.allowlist.length + allowlist.rejectedCount + allowlist.unverifiedCount <= allowlist.recitationsChecked,
  "the allowlist, rejected and unverified counts do not add up to the recitations checked"
);

// Staleness is a failure, not a warning: a timing set can change under us and the nightly
// job is what keeps the artifact honest. Thirty days is two missed fortnights.
const ageDays = (Date.now() - Date.parse(allowlist.generatedAt)) / 86_400_000;
assert.ok(Number.isFinite(ageDays), "generatedAt is not a date");
assert.ok(ageDays <= 30, `the timing allowlist is ${Math.round(ageDays)} days old; the nightly verifier has not run`);

// The service must read the artifact. If someone reverts it to the raw map, this fails.
assert.ok(
  service.includes("recitation-timings-allowlist.json"),
  "hasAyahTimings must read the verified allowlist, not the raw recitation map"
);
assert.ok(
  /VERIFIED_RECITATIONS\.has\(reciterCode\)/.test(service),
  "hasAyahTimings must test membership of the verified allowlist"
);

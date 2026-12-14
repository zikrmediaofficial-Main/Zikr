import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  readManualEpisodeApproval,
  verifyManualEpisodeApproval,
} from "../../src/features/social/services/social-manual-episode-approval";

const BYTES = Buffer.from("a handmade film, not a factory render");
const HASH = createHash("sha256").update(BYTES).digest("hex");

const record = {
  approver: "Muhammed Abdulkader",
  approvedAt: "2026-12-11T22:10:00.000Z",
  fileSha256: HASH,
  durationSeconds: 421,
  title: { youtube: "الحلقة الأولى: يونس", facebook: "الحلقة الأولى: يونس" },
  description: { youtube: "قصة يونس عليه السلام", facebook: "قصة يونس عليه السلام" },
  platformAudience: "general",
  containsSyntheticMedia: true,
};

function fetchOf(bytes: Buffer): typeof fetch {
  return (async () => new Response(new Uint8Array(bytes), { status: 200 })) as unknown as typeof fetch;
}

// A complete record is accepted, and the two platform answers survive the read.
const complete = readManualEpisodeApproval({ manualEpisodeApproval: record });
assert.equal(complete.ok, true);
assert.equal(complete.ok && complete.approval.platformAudience, "general");
assert.equal(complete.ok && complete.approval.containsSyntheticMedia, true);

// No record means no manual path.
assert.deepEqual(readManualEpisodeApproval({}), { ok: false, reason: "no_manual_approval_record" });

// No wildcard, no default approval.
for (const approver of ["auto", "system", "any", "*", "default"]) {
  assert.equal(readManualEpisodeApproval({ manualEpisodeApproval: { ...record, approver } }).ok, false);
}

// The hash has to be a real sha256.
for (const fileSha256 of [undefined, "abc", "z".repeat(64)]) {
  assert.equal(readManualEpisodeApproval({ manualEpisodeApproval: { ...record, fileSha256 } }).ok, false);
}

// An approval dated in the future is not an approval.
assert.equal(
  readManualEpisodeApproval({ manualEpisodeApproval: { ...record, approvedAt: new Date(Date.now() + 3600_000).toISOString() } }).ok,
  false,
);

// Per-platform title and description are required.
assert.equal(readManualEpisodeApproval({ manualEpisodeApproval: { ...record, title: {} } }).ok, false);
assert.equal(readManualEpisodeApproval({ manualEpisodeApproval: { ...record, description: {} } }).ok, false);

// Duration must be plausible.
for (const durationSeconds of [0, -5, 100000]) {
  assert.equal(readManualEpisodeApproval({ manualEpisodeApproval: { ...record, durationSeconds } }).ok, false);
}

// A row may ask for a narrower audience, and only a real value counts.
const unlisted = readManualEpisodeApproval({ manualEpisodeApproval: { ...record, privacyStatus: "unlisted" } });
assert.equal(unlisted.ok && unlisted.approval.privacyStatus, "unlisted");
const noPrivacy = readManualEpisodeApproval({ manualEpisodeApproval: record });
assert.equal(noPrivacy.ok && noPrivacy.approval.privacyStatus, null);
assert.equal(readManualEpisodeApproval({ manualEpisodeApproval: { ...record, privacyStatus: "hidden" } }).ok, false);

// YouTube's two questions are answered in the record or the record is not an approval. A film
// with no generation request has nowhere else to answer them, so a default here would publish
// on a guess.
for (const platformAudience of [undefined, "", "children", "general audience", 7]) {
  assert.deepEqual(
    readManualEpisodeApproval({ manualEpisodeApproval: { ...record, platformAudience } }),
    { ok: false, reason: "platform_audience_missing" },
  );
}
const kids = readManualEpisodeApproval({ manualEpisodeApproval: { ...record, platformAudience: " KIDS " } });
assert.equal(kids.ok && kids.approval.platformAudience, "kids");

// A synthetic-media declaration is a boolean, not a string that looks like one.
for (const containsSyntheticMedia of [undefined, "yes", "true", 1, null]) {
  assert.deepEqual(
    readManualEpisodeApproval({ manualEpisodeApproval: { ...record, containsSyntheticMedia } }),
    { ok: false, reason: "synthetic_media_declaration_missing" },
  );
}
const notSynthetic = readManualEpisodeApproval({ manualEpisodeApproval: { ...record, containsSyntheticMedia: false } });
assert.equal(notSynthetic.ok && notSynthetic.approval.containsSyntheticMedia, false);

// The bytes must be the approved bytes.
const good = await verifyManualEpisodeApproval({ manualEpisodeApproval: record }, "https://cdn.example/film.mp4", fetchOf(BYTES));
assert.equal(good.ok, true);

const bad = await verifyManualEpisodeApproval(
  { manualEpisodeApproval: record },
  "https://cdn.example/film.mp4",
  fetchOf(Buffer.from("some other cut of the film")),
);
assert.equal(bad.ok, false);
assert.equal(bad.ok === false && bad.reason, "manual_approval_hash_mismatch");

const unreadable = await verifyManualEpisodeApproval(
  { manualEpisodeApproval: record },
  "https://cdn.example/film.mp4",
  (async () => new Response("nope", { status: 503 })) as unknown as typeof fetch,
);
assert.equal(unreadable.ok, false);

assert.equal((await verifyManualEpisodeApproval({ manualEpisodeApproval: record }, null, fetchOf(BYTES))).ok, false);

let fetched = 0;
const spy = (async () => {
  fetched += 1;
  return new Response(new Uint8Array(BYTES), { status: 200 });
}) as unknown as typeof fetch;
await verifyManualEpisodeApproval({}, "https://cdn.example/film.mp4", spy);
assert.equal(fetched, 0, "a row with no manual record must not download its media");

console.log("social-manual-episode-approval: ok");

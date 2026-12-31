import assert from "node:assert/strict";

import {
  channelPublicationEvidence,
  identityPatch,
  identityRefusal,
  parseRecordIdentityArgs,
  recordFilmIdentity,
  storedIdentityState,
} from "../../src/features/videos/services/film-identity-record";
import { resolveFilmIdentity } from "../../src/features/videos/services/film-identity";
import { sourceHash, videoContentHash } from "../../src/features/videos/providers/content-hash";

// A handmade film's identity is the sha256 of its own bytes. One film placed before the placement route
// wrote `content.filmSha256` carries none of the three values the publish gate's fingerprint is built
// from, and the gate refuses it for an incomplete fingerprint. Recording them is reading what the file
// is; inventing them would be a claim about a render nobody made.

const FILE = "a".repeat(64);
const OTHER_FILE = "b".repeat(64);
const content = {
  placement: "manual",
  templateVersion: "manual-episode-v1",
  durationSeconds: 200,
  approvedBy: "owner",
  approvedAt: "2026-12-30T10:00:00.000Z",
};
const row = {
  id: "ae48bdf2-821e-42f4-afea-b1b9ac0e82d4",
  status: "completed",
  category: "other",
  video_url: "https://res.cloudinary.com/dcuveyab9/video/upload/v1797604685/prophets-clay/ibrahim-ep6-norm1.mp4",
  source_hash: null,
  content_hash: null,
  template_version: "manual-episode-v1",
  content,
  updated_at: "2026-12-31T00:14:40.000Z",
};

const computed = recordFilmIdentity({ category: "other", content, fileSha256: FILE });
assert.ok(computed, "a 64-hex file digest produces the three values");
assert.equal(computed.filmSha256, FILE, "the film hash is the digest of the file, not a hash of a description");
assert.match(computed.sourceHash, /^[0-9a-f]{64}$/);
assert.match(computed.contentHash, /^[0-9a-f]{64}$/);

// The writer's own rule: a film whose provenance is its bytes reads its identity as that digest, so the
// two column hashes must be exactly what the writer's functions produce for that identity. If this ever
// drifts, the recorded values would be a different film's fingerprint than the writer would write.
const identity = resolveFilmIdentity({ category: "other", content: { ...content, filmSha256: FILE }, description: null });
assert.equal(identity.sourceId, "film-sha256", "the identity kind says the bytes are the provenance");
assert.equal(identity.text, FILE);
assert.equal(computed.sourceHash, sourceHash({ sourceId: identity.sourceId, sourceUrl: "", text: identity.text }));
assert.equal(
  computed.contentHash,
  videoContentHash({
    category: identity.category,
    sourceId: identity.sourceId,
    text: identity.text,
    format: identity.format,
    templateVersion: "manual-episode-v1",
    language: "ar",
    style: "",
  }),
);

// Deterministic, and bound to the bytes: a different file is a different film.
const again = recordFilmIdentity({ category: "other", content, fileSha256: FILE });
assert.deepEqual(again, computed, "the same file and row produce the same three values");
const otherFile = recordFilmIdentity({ category: "other", content, fileSha256: OTHER_FILE });
assert.notEqual(otherFile?.filmSha256, computed.filmSha256);
assert.notEqual(otherFile?.sourceHash, computed.sourceHash, "a different file must move the fingerprint");
assert.notEqual(otherFile?.contentHash, computed.contentHash);
assert.equal(recordFilmIdentity({ category: "other", content, fileSha256: "not-a-digest" }), null);

// Refusals: nothing to record when there is no completed film with a file.
assert.equal(identityRefusal(row), null);
assert.match(String(identityRefusal({ ...row, status: "pending" })), /only a completed film has a file to record/);
assert.match(String(identityRefusal({ ...row, video_url: null })), /names no master/);
assert.match(String(identityRefusal(null)), /no such video_generation_requests row/);

// What the row already carries decides whether this is a repair or a finding.
assert.equal(storedIdentityState(row, computed), "absent", "a row with none of the three is the row this exists for");
assert.equal(
  storedIdentityState(
    { ...row, source_hash: computed.sourceHash, content_hash: computed.contentHash, content: { ...content, filmSha256: FILE } },
    computed,
  ),
  "agree",
  "a row that already carries these values needs nothing",
);
assert.equal(
  storedIdentityState({ ...row, source_hash: "c".repeat(64) }, computed),
  "disagree",
  "a stored hash the file does not produce is a finding, never a value to overwrite",
);

// The write carries the two column hashes and the film hash inside the content record, and keeps
// everything else the placement wrote - the approval a person gave is not this job's to touch.
const patch = identityPatch(row, computed);
assert.equal(patch.source_hash, computed.sourceHash);
assert.equal(patch.content_hash, computed.contentHash);
assert.equal((patch.content as Record<string, unknown>).filmSha256, FILE);
assert.equal((patch.content as Record<string, unknown>).approvedBy, "owner");
assert.equal((patch.content as Record<string, unknown>).placement, "manual");

assert.throws(() => parseRecordIdentityArgs(["--ids", "nope"], "ntflviervzcsrxndbpuk"), /Not a request id/);
assert.throws(() => parseRecordIdentityArgs(["--ids", row.id, "--apply"], "ntflviervzcsrxndbpuk"), /exact confirmation/);
assert.throws(
  () => parseRecordIdentityArgs(["--ids", row.id, "--apply", "--confirmation", "RECORD_FILM_IDENTITY 2 ntflviervzcsrxndbpuk"], "ntflviervzcsrxndbpuk"),
  /exact confirmation/,
);
assert.equal(parseRecordIdentityArgs(["--ids", row.id], "ntflviervzcsrxndbpuk").apply, false, "a run without --apply writes nothing");

// The one approval a hand-placed film can carry is the moment it went out on its channel, and that is
// evidence with a platform and a time - never an assumption. No published row means no approval.
assert.equal(channelPublicationEvidence([]), null, "no rows is no publication");
assert.equal(
  channelPublicationEvidence([{ id: "r1", status: "failed", target_platforms: ["youtube"], published_at: "2026-12-30T10:00:00.000Z" }]),
  null,
  "a row that did not publish is not an approval",
);
assert.equal(
  channelPublicationEvidence([{ id: "r2", status: "published", target_platforms: ["youtube"], published_at: null }]),
  null,
  "a published row with no time cannot be pointed at",
);
assert.deepEqual(
  channelPublicationEvidence([{ id: "r3", status: "published", target_platforms: ["youtube", "facebook"], published_at: "2026-12-30T10:00:00.000Z" }]),
  { rowId: "r3", platforms: ["youtube", "facebook"], publishedAt: "2026-12-30T10:00:00.000Z" },
);

// A replaced master is recorded only when the caller says so, and the values are printed either way.
assert.equal(parseRecordIdentityArgs(["--ids", row.id], "ntflviervzcsrxndbpuk").acceptReplacedMaster, false);
assert.equal(
  parseRecordIdentityArgs(["--ids", row.id, "--accept-replaced-master"], "ntflviervzcsrxndbpuk").acceptReplacedMaster,
  true,
);

console.log("film-identity-record: ok (a handmade film's three hashes come from its own file, and a disagreement is a finding)");

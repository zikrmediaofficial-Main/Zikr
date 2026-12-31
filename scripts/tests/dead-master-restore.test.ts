import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MEDIA_RELEASE_TAG,
  applyRefusal,
  confirmationString,
  digestFromDeadUrl,
  digestMatches,
  parseRestoreArgs,
  planRestore,
  restoreUrlFor,
  type DeadMasterRow,
} from "../../src/features/videos/services/dead-master-restore-policy";

// The safety property of the restore, as values.
//
// 32 of 79 dead masters on 2026-12-31 have an archive twin, and the only thing that makes a twin the
// same film rather than a similar one is that the archive manifest's sha256 begins with the digest the
// Cloudinary public_id ends in. So the three things that must never happen are: a restore of a row
// whose digest does not match, a restore of a row with no twin, and a write that lands on a row no
// longer pointing at the dead master the plan was built from.

const PROJECT = "ntflviervzcsrxndbpuk";
const SHA = "1dc15f3f7d90567ad8cadebae5bcaa88f1c063d28ab71ec63a4e6057139651b3";
const DEAD = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797153473/auto-quran-khatmah-9-18-1dc15f3f7d90567a.mp4";
const ASSET = "auto-quran-khatmah-9-18-1dc15f3f7d90567a-1d8c740e.mp4";

const row: DeadMasterRow = {
  id: "70abc01e-54b7-4b59-b155-bbb61da288ab",
  category: "quran",
  created: "2026-12-12",
  asset: ASSET,
  bytes: 2549783,
  sha256: SHA,
  deadUrl: DEAD,
};

// The digest is read from the row's own public_id, never supplied by the caller.
assert.equal(digestFromDeadUrl(DEAD), "1dc15f3f7d90567a");
assert.equal(digestFromDeadUrl("https://res.cloudinary.com/dcuveyab9/video/upload/v1/no-digest-here.mp4"), null);
assert.equal(digestFromDeadUrl("not a url"), null);

// The archive copy is the same bytes only when the manifest agrees with that digest.
assert.equal(digestMatches("1dc15f3f7d90567a", SHA), true);
assert.equal(digestMatches("1dc15f3f7d90567a", "ffffffffffffffff" + SHA.slice(16)), false, "a different digest must not match");
assert.equal(digestMatches(null, SHA), false);
assert.equal(digestMatches("1dc15f3f7d90567a", "short"), false);

// The restore URL is the archive tag the rest of the catalog already uses.
assert.equal(
  restoreUrlFor(ASSET),
  "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/" + MEDIA_RELEASE_TAG + "/" + ASSET,
);
assert.throws(() => restoreUrlFor(""), /plain file name/);
assert.throws(() => restoreUrlFor("dir/file.mp4"), /plain file name/);

// RED: a row with no twin is not restorable, and it is refused rather than dropped.
const noTwin = planRestore([{ ...row, id: "aaaaaaaa-0000-4000-8000-000000000000", asset: "NO TWIN" }]);
assert.equal(noTwin.restores.length, 0);
assert.match(String(noTwin.refused[0]?.reason), /no archive twin/);

// RED: a digest that does not match the manifest is a look-alike film, and it is refused.
const mismatch = planRestore([{ ...row, id: "bbbbbbbb-0000-4000-8000-000000000000", sha256: "f".repeat(64) }]);
assert.equal(mismatch.restores.length, 0);
assert.match(String(mismatch.refused[0]?.reason), /does not begin with the digest/);

// RED: a dead URL with no digest in its public_id cannot be proven the same bytes.
const noDigest = planRestore([{ ...row, id: "cccccccc-0000-4000-8000-000000000000", deadUrl: "https://res.cloudinary.com/dcuveyab9/video/upload/v1/film.mp4" }]);
assert.equal(noDigest.restores.length, 0);
assert.match(String(noDigest.refused[0]?.reason), /carries no digest/);

// RED: the same row twice is refused rather than written twice.
const duplicate = planRestore([row, row]);
assert.equal(duplicate.restores.length, 1);
assert.match(String(duplicate.refused[0]?.reason), /duplicate id/);

// GREEN: the row that does match plans one restore, with its URL built from the archive tag.
const plan = planRestore([row]);
assert.equal(plan.refused.length, 0);
assert.equal(plan.restores.length, 1);
assert.equal(plan.restores[0]?.restoreUrl, restoreUrlFor(ASSET));

// RED: the write is filtered on the dead URL, so a row somebody else repaired is not written again.
assert.equal(applyRefusal({ video_url: DEAD, status: "completed" }, DEAD), null);
assert.match(String(applyRefusal({ video_url: "https://github.com/x/y.mp4", status: "completed" }, DEAD)), /no longer points at the dead master/);
assert.match(String(applyRefusal(null, DEAD)), /no such video request/);

// The confirmation names the count, so a one-row repair cannot be confirmed with the batch string.
assert.equal(confirmationString(1, PROJECT), "RESTORE_DEAD_MASTERS 1 " + PROJECT);
assert.notEqual(confirmationString(1, PROJECT), confirmationString(32, PROJECT));
assert.deepEqual(parseRestoreArgs(["--only", "a,b", "--apply", "--confirmation", "x"], PROJECT, "f.json"), {
  file: "f.json",
  apply: true,
  confirmation: "x",
  only: ["a", "b"],
});
assert.throws(() => parseRestoreArgs(["--nonsense"], PROJECT, "f.json"), /unknown flag/);

// The committed list is the plan: 32 rows, every digest matching its own public_id, no twinless row.
const manifest = JSON.parse(readFileSync("scripts/data/dead-master-restore-2026-12-31.json", "utf8")) as {
  rows: DeadMasterRow[];
};
assert.equal(manifest.rows.length, 32, "the committed list is the 32 restorable rows and nothing else");
for (const entry of manifest.rows) {
  assert.equal(digestMatches(digestFromDeadUrl(entry.deadUrl), entry.sha256), true, "digest must match for " + entry.id);
  assert.notEqual(entry.asset, "NO TWIN", "no twinless row may be in the restore list: " + entry.id);
  assert.ok(Number(entry.bytes) > 0, "every restored row records its byte size: " + entry.id);
}
const committed = planRestore(manifest.rows);
assert.equal(committed.refused.length, 0, "the committed list plans cleanly: " + JSON.stringify(committed.refused));
assert.equal(committed.restores.length, 32);

console.log("dead-master-restore: 32 rows planned, every digest matching, refusals proven");

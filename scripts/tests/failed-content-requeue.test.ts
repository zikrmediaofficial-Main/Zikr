import assert from "node:assert/strict";

import {
  REQUEUE_TABLES,
  closePatch,
  closeRefusal,
  parseCloseArgs,
  parseRequeueArgs,
  requeueBlockedByVerdict,
  requeuePatch,
  requeueRefusal,
} from "../../src/features/social/services/failed-content-requeue";
import { videoVerdictFailureDiagnostics } from "../jobs/content-publishing";

// The requeue exists because a refusal is a dead end: the publisher claims only `queued` rows and writes
// a refusal as `failed`, then never looks at the row again. So the cases that matter are the ones where
// putting a row back would be wrong, and the one where it is right.

const failedFilm = {
  id: "feb402fb-ab6f-4a55-88df-54122293e5d2",
  content_table: "videos",
  content_id: "b6cbb6dd-c71c-483e-8eb4-3e6d381ae6d4",
  status: "failed",
  scheduled_at: "2026-12-31T00:00:00.000Z",
  updated_at: "2026-12-29T14:24:27.232000+00:00",
  error_message: "Generated video is not an unpublished, verified, QA-approved, available ZIKR-owned media asset.",
};

assert.equal(requeueRefusal(failedFilm), null, "a failed film row is the row this tool exists for");
assert.match(
  String(requeueRefusal({ ...failedFilm, status: "queued" })),
  /status is queued/,
  "a row that is already queued needs nothing, and must not be touched by a repair",
);
assert.match(String(requeueRefusal({ ...failedFilm, status: "published" })), /only a refused row/);
assert.match(String(requeueRefusal({ ...failedFilm, status: "processing" })), /only a refused row/);
assert.match(String(requeueRefusal(null)), /no such content_publish_queue row/);
assert.match(
  String(requeueRefusal({ ...failedFilm, content_table: "articles" })),
  /not one this tool requeues \(videos\)/,
  "the tool is scoped to films; widening it is an edit with a reason, not a flag",
);
assert.match(String(requeueRefusal({ ...failedFilm, content_id: null })), /names no content/);
assert.deepEqual([...REQUEUE_TABLES], ["videos"]);

// Today's gate and the film's master are two separate reasons, because they need different people.
assert.match(
  String(requeueBlockedByVerdict({ failures: ["not approved"], masterUrl: "https://example.test/a.mp4", masterProbe: "live" })),
  /today's gate refuses this film: not approved/,
);
assert.match(
  String(requeueBlockedByVerdict({ failures: [], masterUrl: null, masterProbe: null })),
  /names no master to probe/,
);
assert.match(
  String(requeueBlockedByVerdict({ failures: [], masterUrl: "https://example.test/a.mp4", masterProbe: "dead" })),
  /master does not resolve \(probe dead\)/,
  "a dead master means the film needs its film back first, not a second refusal",
);
assert.match(
  String(requeueBlockedByVerdict({ failures: [], masterUrl: "https://example.test/a.mp4", masterProbe: "unknown" })),
  /probe unknown/,
  "a timeout is not proof of a master, so it is not proof the requeue will work",
);
assert.equal(
  requeueBlockedByVerdict({ failures: [], masterUrl: "https://example.test/a.mp4", masterProbe: "live" }),
  null,
  "the gate passes today and the master resolves: this row is ready to go back in the queue",
);

// The write clears the old refusal. A row carrying a reason it no longer has is a verdict from a gate
// that no longer exists, which is the defect the gate fingerprint was introduced to stop.
const patch = requeuePatch(new Date("2026-12-31T22:00:00.000Z"));
assert.deepEqual(patch, { status: "queued", scheduled_at: "2026-12-31T22:00:00.000Z", error_message: null });

// The publisher's refusal is the verdict's failures, not a second opinion about them.
assert.equal(videoVerdictFailureDiagnostics({ failures: [] }), null, "no failures means the publisher must not refuse");
assert.equal(
  videoVerdictFailureDiagnostics({ failures: ["a", "b"] }),
  "a; b",
  "every reason the gate gave reaches the refusal, so the row records what actually blocked it",
);

// The confirmation describes the list that is actually being written.
assert.throws(() => parseRequeueArgs(["--ids", "nope"], "ntflviervzcsrxndbpuk"), /Not a content_publish_queue row id/);
assert.throws(() => parseRequeueArgs(["--ids", failedFilm.id, "--apply"], "ntflviervzcsrxndbpuk"), /exact confirmation/);
assert.throws(
  () => parseRequeueArgs(["--ids", failedFilm.id, "--apply", "--confirmation", "REQUEUE_CONTENT 2 ntflviervzcsrxndbpuk"], "ntflviervzcsrxndbpuk"),
  /exact confirmation/,
  "a confirmation written for a longer list must not apply a shorter one",
);
const parsed = parseRequeueArgs(
  ["--ids", `${failedFilm.id},${failedFilm.id}`, "--apply", "--confirmation", "REQUEUE_CONTENT 1 ntflviervzcsrxndbpuk"],
  "ntflviervzcsrxndbpuk",
);
assert.deepEqual(parsed.ids, [failedFilm.id], "the same row twice is one row, and the confirmation counts what will be written");
assert.equal(parsed.apply, true);
assert.equal(parseRequeueArgs(["--ids", failedFilm.id], "ntflviervzcsrxndbpuk").apply, false, "a run without --apply writes nothing");

// Closing a stale row: only a refused row, only a film, and only with a note saying why. The record is
// kept - the refusal is evidence, and deleting it would leave the next person unable to see it happened.
assert.equal(closeRefusal(failedFilm), null);
assert.match(String(closeRefusal({ ...failedFilm, status: "queued" })), /only a refused row is closed/);
assert.match(String(closeRefusal({ ...failedFilm, content_table: "articles" })), /not one this tool closes/);
assert.equal(closePatch("stale: the film is already published", new Date("2027-01-01T00:00:00.000Z")).status, "cancelled");
assert.throws(() => closePatch("   ", new Date()), /needs a note/);
assert.throws(() => parseCloseArgs(["--ids", failedFilm.id], "ntflviervzcsrxndbpuk"), /saying why/);
assert.throws(
  () => parseCloseArgs(["--ids", failedFilm.id, "--note", "stale", "--apply", "--confirmation", "CLOSE_STALE_CONTENT 2 ntflviervzcsrxndbpuk"], "ntflviervzcsrxndbpuk"),
  /exact confirmation/,
);
const closeArgs = parseCloseArgs(["--ids", failedFilm.id, "--note", "stale: already published", "--apply", "--confirmation", "CLOSE_STALE_CONTENT 1 ntflviervzcsrxndbpuk"], "ntflviervzcsrxndbpuk");
assert.equal(closeArgs.apply, true);
assert.equal(closeArgs.note, "stale: already published");

console.log("failed-content-requeue: ok (a refused row is judged by today's gate and today's master before it goes back)");

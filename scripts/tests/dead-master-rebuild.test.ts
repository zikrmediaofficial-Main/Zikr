import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  buildRebuildMarker,
  hasDeadProbeRebuildMarker,
  parseRebuildArgs,
  rebuildPatch,
  rebuildRefusal,
  stampRefusal,
  type RebuildableRow,
} from "../../src/features/videos/services/dead-master-rebuild-policy";
import { catalogSlugForRequestId, splitAlreadyPublishedRequests } from "../../src/features/videos/services/published-film-guards";

// The safety of the rebuild, as values.
//
// The case: 45 completed requests whose master no longer resolves, invisible to every repair path -
// the worker claims pending/retry_wait only, the seeder treats completed as a live film. The flip to
// pending is the only way back, and the two things that must never happen are: a row with a WORKING
// master being flipped (which throws away a film), and a flip on evidence that does not exist.

const DEAD = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797330022/auto-quran-qa-12-108-dc6aeee0258d16df.mp4";
const row = (over: Partial<RebuildableRow> = {}): RebuildableRow => ({
  id: "b6cbb6dd-c71c-483e-8eb4-3e6d381ae6d4",
  status: "completed",
  video_url: DEAD,
  category: "other",
  content: { textAr: "نص", longForm: true, render: { cardText: "x" }, mediaStorage: { publicId: "auto-x" } },
  ...over,
});

// RED: a dead master on a completed row is the case this exists for.
assert.equal(rebuildRefusal(row(), "dead"), null);

// RED: a master that still resolves is never rebuilt over. That is every row already restored from the
// release archive, and flipping one would throw away a working film to re-render it.
assert.equal(rebuildRefusal(row(), "live"), "the master still resolves; nothing to rebuild");

// RED: a probe that could not prove death is not evidence of death.
assert.match(String(rebuildRefusal(row(), "unknown")), /could not prove the master is dead/);

// RED: only completed rows. A pending row is already the worker's; a failed row has its own path.
for (const status of ["pending", "retry_wait", "processing", "failed", "cancelled", null]) {
  assert.match(String(rebuildRefusal(row({ status }), "dead")), /not completed/, `status ${String(status)} is refused`);
}

// RED: no URL means nothing to prove.
assert.match(String(rebuildRefusal(row({ video_url: null }), "dead")), /no video_url/);
assert.match(String(rebuildRefusal(row({ video_url: "  " }), "dead")), /no video_url/);

// THE PATCH: the film that no longer exists is described by content.render and content.mediaStorage, so
// both go. Everything the rebuild renders FROM stays - clearing the source would turn a rebuild into a
// re-authoring.
const marker = buildRebuildMarker({ url: DEAD, outcome: "http", status: 404, now: new Date("2026-12-31T21:00:00Z") });
const patch = rebuildPatch(row(), new Date("2026-12-31T21:00:00Z"), marker);
assert.equal(patch.status, "pending");
assert.equal(patch.video_url, null);
assert.equal(patch.thumbnail_url, null);
assert.equal(patch.error_message, null);
assert.equal(patch.updated_at, "2026-12-31T21:00:00.000Z");
const content = patch.content as Record<string, unknown>;
assert.ok(!("render" in content), "the dead film's render record is dropped");
assert.ok(!("mediaStorage" in content), "and its stored bytes record");
assert.equal(content.textAr, "نص", "the source text survives");
assert.equal(content.longForm, true, "and the length class, so the rebuild is not re-measured as a short");
assert.deepEqual(
  content.rebuildPending,
  { probedUrl: DEAD, probeOutcome: "http", probeStatus: 404, probedAt: "2026-12-31T21:00:00.000Z" },
  "the marker carries the probe that justified the flip, not a boolean",
);

// ---- the marker, and what the claim guard may do with it -------------------------------------------
// 45 published films have a master that returns 404. The claim guard that stops a published film being
// re-rendered is right for a watchable film and wrong for those, so the rebuild leaves this evidence and
// the guard honours exactly this shape. Everything below is a way it must NOT be honoured.
const flipped = { status: "pending", video_url: null, content: { ...content } };
assert.equal(hasDeadProbeRebuildMarker(flipped), true, "a published row with dead-probe evidence is rebuildable");
assert.equal(
  hasDeadProbeRebuildMarker({ ...flipped, content: { ...content, rebuildPending: { ...marker, probeStatus: 500 } } }),
  false,
  "a 500 is not evidence the master is gone",
);
assert.equal(
  hasDeadProbeRebuildMarker({ ...flipped, content: { ...content, rebuildPending: { ...marker, probeOutcome: "dns" } } }),
  false,
  "a dns marker without a null status is not the dns case",
);
assert.equal(
  hasDeadProbeRebuildMarker({ ...flipped, content: { ...content, rebuildPending: { probedUrl: DEAD, probeOutcome: "http", probeStatus: 404 } } }),
  false,
  "a marker with no probedAt is not evidence",
);
assert.equal(
  hasDeadProbeRebuildMarker({ ...flipped, content: { ...content, rebuildPending: { ...marker, probedUrl: " " } } }),
  false,
  "a marker that does not name the URL it probed is not evidence",
);
assert.equal(hasDeadProbeRebuildMarker({ ...flipped, content: { textAr: "نص" } }), false, "no marker, no exception");
assert.equal(
  hasDeadProbeRebuildMarker({ ...flipped, status: "completed" }),
  false,
  "a completed row is never claimed on a marker",
);
assert.equal(
  hasDeadProbeRebuildMarker({ ...flipped, video_url: "https://example.com/live.mp4" }),
  false,
  "a row that points at a file is not waiting on a rebuild - this is what makes the marker expire on completion",
);

// ---- the guard itself ------------------------------------------------------------------------------
const publishedId = "b6cbb6dd-c71c-483e-8eb4-3e6d381ae6d4";
const published = new Set([catalogSlugForRequestId(publishedId)]);
assert.deepEqual(
  splitAlreadyPublishedRequests([{ id: publishedId, status: "pending", video_url: null, content: { textAr: "نص" } }], published),
  { claimable: [], skipped: [{ id: publishedId, status: "pending", video_url: null, content: { textAr: "نص" } }] },
  "a published row with no marker is still skipped - the guard against re-rendering a live film is unchanged",
);
assert.equal(
  splitAlreadyPublishedRequests([flippedRow()], published).claimable.length,
  1,
  "a published row carrying dead-probe evidence is claimable",
);
assert.equal(
  splitAlreadyPublishedRequests(
    [{ id: publishedId, status: "pending", video_url: null, content: { ...content, rebuildPending: { ...marker, probeStatus: 200 } } }],
    published,
  ).skipped.length,
  1,
  "a marker whose probe says the master answers is not honoured",
);
function flippedRow() {
  return { id: publishedId, status: "pending", video_url: null, content: { ...content } };
}

// THE CONFIRMATION, and the count is the count of distinct ids.
const P = "ntflviervzcsrxndbpuk";
const ID = "b6cbb6dd-c71c-483e-8eb4-3e6d381ae6d4";
assert.throws(() => parseRebuildArgs(["--ids", ID, "--apply"], P), /Refusing to write without the exact confirmation\. Type: REBUILD_DEAD_MASTERS 1 ntflviervzcsrxndbpuk/);
assert.throws(() => parseRebuildArgs(["--ids", ID, "--apply", "--confirmation", "REBUILD_DEAD_MASTERS 2 ntflviervzcsrxndbpuk"], P), /Refusing to write/);
assert.equal(parseRebuildArgs(["--ids", `${ID},${ID}`, "--apply", "--confirmation", "REBUILD_DEAD_MASTERS 1 ntflviervzcsrxndbpuk"], P).ids.length, 1);
assert.equal(parseRebuildArgs(["--ids", ID], P).apply, false, "a dry run needs no confirmation");
assert.throws(() => parseRebuildArgs(["--ids", "nope"], P), /Not a request id/);

// THE PROBE, pinned at its source: it must treat a hostname that does not resolve as dead (that is the
// row on the Supabase project that is gone) and everything it cannot classify as unknown.
//
// It moved out of this job on 2026-12-31, when the requeue job needed the same question answered and a
// second copy of the rule was the alternative. So this reads the module the job actually imports rather
// than a fixed path: if the probe moves again, this fails naming where it went, instead of passing
// against a file that no longer holds the rule.
const job = readFileSync("scripts/jobs/rebuild-dead-masters.ts", "utf8");
const probeImport = /from "([^"]*master-probe[^"]*)"/.exec(job)?.[1];
assert.ok(probeImport, "the rebuild job imports the master probe rather than carrying its own copy");
const probeFile = [resolve("scripts/jobs", probeImport), resolve("scripts/jobs", probeImport) + ".ts"].find((candidate) => existsSync(candidate));
assert.ok(probeFile, `the probe module the job imports is not on disk: ${probeImport}`);
const probe = readFileSync(String(probeFile), "utf8");
assert.match(probe, /response\.status === 404 \|\| response\.status === 410/, "404 and 410 are dead");
assert.match(probe, /ENOTFOUND/, "a hostname that does not resolve is dead");
assert.match(probe, /verdict: "unknown"/, "and everything else is unknown, not dead");
// A temporary resolver failure is NOT death. It was mapped to "dead" in the first cut, and the assertion
// above passed anyway because it only looked for ENOTFOUND: a batch of ten rows would have had their
// masters cleared on one bad minute of DNS.
// Comments in that file name EAI_AGAIN to explain why it is not there, so the assertion reads the code:
// a line that is not a comment must never branch on it.
const jobCode = probe
  .split("\n")
  .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
  .join("\n");
assert.equal(
  /EAI_AGAIN/.test(jobCode),
  false,
  "EAI_AGAIN is a temporary resolver failure, not evidence that the master is gone",
);

// ---- stamping the marker onto a row a previous run already flipped ----------------------------------
// The rebuild and the marker did not land together, so b6cbb6dd sits pending with no master and no
// evidence and the claim guard correctly refuses it. Stamping records the probe and nothing else: it
// writes no status and no master, and it only touches a row that is already waiting on a claim.
const alreadyFlipped = (over: Partial<RebuildableRow> = {}): RebuildableRow => ({
  id: "b6cbb6dd-c71c-483e-8eb4-3e6d381ae6d4",
  status: "pending",
  video_url: null,
  category: "other",
  content: { textAr: "نص" },
  ...over,
});
assert.equal(stampRefusal(alreadyFlipped(), "dead"), null, "a pending row with no master may be stamped");
assert.match(
  String(stampRefusal(alreadyFlipped({ status: "completed" }), "dead")),
  /only a row already waiting on a claim can be stamped/,
);
assert.match(
  String(stampRefusal(alreadyFlipped({ video_url: "https://example.com/live.mp4" }), "dead")),
  /still names a master/,
);
assert.match(String(stampRefusal(alreadyFlipped(), "live")), /still resolves/);
assert.match(String(stampRefusal(alreadyFlipped(), "unknown")), /could not prove/);
assert.equal(
  parseRebuildArgs(["--ids", ID, "--stamp-marker", "https://example.com/gone.mp4"], P).stampUrl,
  "https://example.com/gone.mp4",
  "the stamp mode carries the URL that was probed",
);
assert.throws(
  () => parseRebuildArgs(["--ids", ID, "--stamp-marker", "not-a-url"], P),
  /takes the URL that was probed/,
);
assert.equal(parseRebuildArgs(["--ids", ID], P).stampUrl, null, "a normal run stamps nothing");

console.log("dead master rebuild: flips only proven-dead completed rows, keeps the source, refuses the rest");

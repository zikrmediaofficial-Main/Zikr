/**
 * The sweep's two properties, built from an artefact rather than from a live queue.
 *
 * On 2026-12-23 a publisher run woke at 09:22:23Z, claimed nothing and returned; the film rendered
 * just before it had no queue row and nothing that would ever look for one. One film in seven days
 * needed a person with SQL access to notice. This test builds that situation - one finished film, an
 * empty queue - and asserts what the sweep does to it, so the proof is about the behaviour rather
 * than about the sweep having run.
 *
 * The second assertion matters more than the first: a sweep that writes on its second pass is a
 * duplicate factory, and this morning began with a duplicate-publish risk.
 */
import assert from "node:assert/strict";
import { mergeSweepMarker, sweepMissingQueueRows, type SweepCandidate, type SweepDeps } from "../../src/features/social/services/video-queue-backfill-sweep";

type FakeRow = { id: string; content_id: string; status: string };

/** A queue that lives in memory, so "nothing was written" is a fact about the array, not a log line. */
function fakeQueue(films: SweepCandidate[]) {
  const rows: FakeRow[] = [];
  const enqueued: string[] = [];
  let nextRow = 0;
  const deps: SweepDeps = {
    findCandidates: async (limit: number) => films.slice(0, limit),
    existingRows: async (contentId: string) =>
      rows.filter((row) => row.content_id === contentId).map((row) => ({ id: row.id, status: row.status })),
    enqueue: async (candidate: SweepCandidate) => {
      enqueued.push(candidate.id);
      nextRow += 1;
      rows.push({ id: `queue-row-${nextRow}`, content_id: candidate.id, status: "queued" });
      return { status: "queued" };
    },
    apply: true,
  };
  return { deps, rows, enqueued };
}

// A finished film with no queue row: the sweep queues it, once.
const first = fakeQueue([{ id: "film-a", category: "quran" }]);
const firstPass = await sweepMissingQueueRows(first.deps, 25);
assert.equal(firstPass.queued, 1, "a finished film with no queue row must be queued");
assert.deepEqual(firstPass.found, [], "nothing was found already queued on the first pass");
assert.equal(first.rows.length, 1, "exactly one queue row must exist after the first pass");
assert.equal(first.rows[0].content_id, "film-a", "the row must point at the film that was missing");
assert.equal(first.rows[0].status, "queued", "the row must be queued, not written in another state");

// The second pass finds its own work and writes nothing.
const secondPass = await sweepMissingQueueRows(first.deps, 25);
assert.equal(secondPass.queued, 0, "the second pass must not queue anything");
// The fake counts the calls, so this is a fact about the sweep and not about the result object.
assert.equal(first.enqueued.length, 1, "enqueue must have been called exactly once across both passes");
assert.equal(first.rows.length, 1, "the second pass must not add a row");
assert.deepEqual(secondPass.found, [{ id: "film-a", rowIds: ["queue-row-1"] }], "the second pass must report the row it found");

// A refusal is reported with its reason rather than skipped: a film must not go missing twice.
const refusing: SweepDeps = {
  findCandidates: async () => [{ id: "film-b", category: "quran" }],
  existingRows: async () => [],
  enqueue: async () => ({ status: "not_required", reason: "external publishing is disabled" }),
  apply: true,
};
const refusedPass = await sweepMissingQueueRows(refusing, 25);
assert.equal(refusedPass.queued, 0, "a declined film must not be counted as queued");
assert.deepEqual(refusedPass.refused, [{ id: "film-b", reason: "external publishing is disabled" }], "the refusal must carry the publisher's own reason");

// A dry run discovers without writing.
const dry = fakeQueue([{ id: "film-c", category: "adhkar" }]);
const dryPass = await sweepMissingQueueRows({ ...dry.deps, apply: false }, 25);
assert.deepEqual(dryPass.wouldQueue, ["film-c"], "a dry run must name what it would queue");
assert.equal(dry.rows.length, 0, "a dry run must write nothing");

// The marker is additive: a swept row stays publishable because nothing it already carried is lost.
const existingMetadata = { platformResults: [{ platform: "youtube", remoteId: "abc" }], reciter: "alafasy", attempts: 0 };
const marked = mergeSweepMarker(existingMetadata, "film-d", "2026-12-23T12:00:00Z");
assert.deepEqual(marked.platformResults, existingMetadata.platformResults, "the marker must not drop platformResults");
assert.equal(marked.reciter, "alafasy", "the marker must not drop the reciter");
assert.equal(marked.sweep, "queue-sweep:film-d", "the marker must name the sweep and the film it swept");
assert.equal(mergeSweepMarker(null, "film-e", "2026-12-23T12:00:00Z").sweep, "queue-sweep:film-e", "a row with no metadata still gets the marker");

console.log("[video-queue-backfill-sweep] one row on the first pass, nothing on the second, refusals carry their reason");

import assert from "node:assert/strict";
import { overdueRowState, partitionOverdueQueueRows } from "../../scripts/jobs/social-publishing";

/**
 * A past-due queue row is one of three things, and the drain must tell them apart.
 *
 * On 2026-12-20 a row held on purpose by the recitation gate was indistinguishable from a row that
 * had died: both were "past due and still queued", so the pass threw and publishing was stopped for
 * three and a half hours while nothing was wrong with the queue. Writing a reason onto the row did
 * not help either - the guard threw on any overdue row regardless of its reason - which is the
 * behaviour this asserts against.
 */

// 1. Held: waiting for a decision. Not a stall, and not invisible either.
{
  const row = { id: "held-1", held: true, reasonRecorded: true };
  assert.equal(overdueRowState(row), "held");
  const { stalls, held } = partitionOverdueQueueRows([row]);
  assert.equal(stalls.length, 0, "a held row must not be counted as a stall");
  assert.equal(held.length, 1, "a held row must still be counted and reported");
}

// 2. A held row with no reason on it is still held: the hold is the fact, the sentence is not.
{
  const { stalls, held } = partitionOverdueQueueRows([{ id: "held-2", held: true, reasonRecorded: false }]);
  assert.equal(stalls.length, 0);
  assert.equal(held.length, 1);
}

// 3. Explained: past due, carrying its own reason. Reported, does not fail the pass.
{
  const row = { id: "explained-1", held: false, reasonRecorded: true };
  assert.equal(overdueRowState(row), "explained");
  const { stalls, explained } = partitionOverdueQueueRows([row]);
  assert.equal(stalls.length, 0, "a row that says why it is waiting is not an unexplained stall");
  assert.equal(explained.length, 1);
}

// 4. Stall: past due with no reason at all. This is the case the guard exists for, and the only one
//    that fails the pass.
{
  const row = { id: "stall-1", held: false, reasonRecorded: false };
  assert.equal(overdueRowState(row), "stall");
  const { stalls } = partitionOverdueQueueRows([row]);
  assert.equal(stalls.length, 1, "an unexplained past-due row must still fail the pass");
}

// 5. Mixed: one of each, and the partition keeps them apart without losing any.
{
  const rows = [
    { id: "a", held: true, reasonRecorded: true },
    { id: "b", held: false, reasonRecorded: true },
    { id: "c", held: false, reasonRecorded: false },
    { id: "d", held: true, reasonRecorded: false },
  ];
  const { stalls, explained, held } = partitionOverdueQueueRows(rows);
  assert.deepEqual(stalls.map((r) => r.id), ["c"]);
  assert.deepEqual(explained.map((r) => r.id), ["b"]);
  assert.deepEqual(held.map((r) => r.id), ["a", "d"]);
  assert.equal(stalls.length + explained.length + held.length, rows.length, "no row may be dropped");
}

// 6. The old behaviour, named: every overdue row failed the pass. Nothing may reintroduce it.
{
  const all = [
    { id: "held", held: true, reasonRecorded: true },
    { id: "explained", held: false, reasonRecorded: true },
  ];
  const { stalls } = partitionOverdueQueueRows(all);
  assert.notEqual(stalls.length, all.length, "held and explained rows must not all be treated as stalls");
}

console.log("Overdue queue states passed: held, explained and stall are told apart and none is dropped.");

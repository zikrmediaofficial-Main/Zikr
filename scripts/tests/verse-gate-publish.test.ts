import assert from "node:assert/strict";
import test from "node:test";

import {
  CLAY_CONTENT_TYPE,
  checkVerseGateForItem,
  classifyGateRun,
  clayManifestPathForItem,
  publishRowThroughVerseGate,
  verseGateRefusalForItem,
} from "../../src/features/social/services/verse-gate-publish";

/**
 * The rules under test, and the two of them that are easy to conflate:
 *
 * 1. A clay row whose manifest does not pass the verse gate makes no platform call, and a row that
 *    is not clay publishes as it always did - in the same tick, with the earlier sweep not involved.
 * 2. "The gate refused this film" and "the gate could not run" are different answers. A refusal is
 *    terminal: a person fixes the manifest. A gate that could not run holds the row and retries it,
 *    because a missing python3 or a twenty second timeout is a broken instrument, not a bad film.
 *
 * The incident: a gate that ran as a pre-claim sweep inside a try/catch could be skipped by a row
 * becoming due between the sweep and the claim, and could fail silently. So the check that counts
 * lives at the moment of publishing, and these cases prove the platform call is never reached when
 * it says no - and that the two kinds of no reach different rows.
 */

const CLAY_ROW = {
  content_type: CLAY_CONTENT_TYPE,
  metadata: { manualEpisodeApproval: { manifestPath: "scripts/clay-series/manifests/adam.json" } },
};

const NON_CLAY_ROW = {
  content_type: "quran_video",
  metadata: { manualEpisodeApproval: { manifestPath: "scripts/clay-series/manifests/adam.json" } },
};

function recordingPublisher() {
  const calls: string[] = [];
  return {
    calls,
    publish: async () => {
      calls.push("published");
      return { ok: true, remoteId: "remote-1" };
    },
  };
}

test("a refused clay row makes no platform call and carries an actionable reason", async () => {
  const publisher = recordingPublisher();
  const outcome = await publishRowThroughVerseGate(CLAY_ROW, publisher.publish, async () => ({
    verdict: "refuse",
    reason: "REFUSED: fragment_without_marker on البقرة ٣٠ (a1)",
  }));

  assert.equal(outcome.attempted, false);
  assert.equal(publisher.calls.length, 0, "the platform must not be called when the gate refuses");
  assert.deepEqual(outcome.result, {
    ok: false,
    providerCallSkipped: true,
    verseGateBlocked: true,
    error: "Verse gate refused this film: REFUSED: fragment_without_marker on البقرة ٣٠ (a1)",
  });
});

test("a refused row is not held: a wrong film needs a person, not a retry", async () => {
  const outcome = await publishRowThroughVerseGate(CLAY_ROW, async () => ({ ok: true }), async () => ({
    verdict: "refuse",
    reason: "REFUSED: list_without_gap_marker on الحجر ٢٦، ٢٨ (a2)",
  }));
  assert.equal(outcome.attempted, false);
  assert.equal(outcome.attempted === false && outcome.held, false);
  assert.equal(outcome.attempted === false && outcome.result.verseGateUnavailable, undefined);
});

test("a gate that could not run holds the row instead of failing it", async () => {
  const publisher = recordingPublisher();
  const outcome = await publishRowThroughVerseGate(CLAY_ROW, publisher.publish, async () => ({
    verdict: "unavailable",
    reason: "python3 is not available on this runner, so the verse gate could not run",
  }));

  assert.equal(outcome.attempted, false);
  assert.equal(publisher.calls.length, 0, "nothing was decided about the film, so it must not publish either");
  assert.equal(outcome.attempted === false && outcome.held, true, "a broken instrument holds the row, it does not spend it");
  assert.deepEqual(outcome.result, {
    ok: false,
    providerCallSkipped: true,
    verseGateUnavailable: true,
    error: "Verse gate could not check this film: python3 is not available on this runner, so the verse gate could not run.",
  });
});

test("a passing clay row publishes, and the outcome says it was attempted", async () => {
  const publisher = recordingPublisher();
  const outcome = await publishRowThroughVerseGate(CLAY_ROW, publisher.publish, async () => ({ verdict: "allow" }));

  assert.equal(outcome.attempted, true);
  assert.equal(publisher.calls.length, 1);
  assert.deepEqual(outcome.result, { ok: true, remoteId: "remote-1" });
});

test("one tick, two rows: the clay row is blocked while the other still publishes", async () => {
  const clay = recordingPublisher();
  const other = recordingPublisher();
  // The earlier sweep is not in this path at all: whatever it did or failed to do, both rows are
  // decided here, on their own merits.
  const gate = async (row: { content_type: string }) =>
    row.content_type === CLAY_CONTENT_TYPE
      ? ({ verdict: "refuse" as const, reason: "REFUSED: fragment_without_marker on البقرة ٣٠ (a1)" })
      : ({ verdict: "allow" as const });

  const clayOutcome = await publishRowThroughVerseGate(CLAY_ROW, clay.publish, gate);
  const otherOutcome = await publishRowThroughVerseGate(NON_CLAY_ROW, other.publish, gate);

  assert.equal(clayOutcome.attempted, false);
  assert.equal(clay.calls.length, 0);
  assert.equal(otherOutcome.attempted, true);
  assert.equal(other.calls.length, 1, "a non-clay row must not be held by the clay gate");
});

test("a row that names no manifest is held, not refused: nothing was decided about its verses", async () => {
  const outcome = await checkVerseGateForItem({ content_type: CLAY_CONTENT_TYPE, metadata: {} });
  assert.equal(outcome.verdict, "unavailable");
  assert.match(String(outcome.verdict === "unavailable" ? outcome.reason : ""), /does not name the manifest/);
  assert.match(String(await verseGateRefusalForItem({ content_type: CLAY_CONTENT_TYPE, metadata: {} })), /^Verse gate held:/);
});

test("a manifest path outside the manifests directory is held, and the path is quoted", async () => {
  const outcome = await checkVerseGateForItem({
    content_type: CLAY_CONTENT_TYPE,
    metadata: { manualEpisodeApproval: { manifestPath: "../../etc/passwd" } },
  });
  assert.equal(outcome.verdict, "unavailable");
  const reason = outcome.verdict === "unavailable" ? outcome.reason : "";
  assert.match(reason, /is not a path under/);
  assert.match(reason, /\.\.\/\.\.\/etc\/passwd/);
});

test("a non-clay row is never gated, whatever its metadata says", async () => {
  const outcome = await checkVerseGateForItem({ content_type: "quran_video", metadata: {} });
  assert.deepEqual(outcome, { verdict: "allow" });
});

test("the manifest path is read from the approval, which is where the placement writes it", () => {
  assert.equal(clayManifestPathForItem(CLAY_ROW), "scripts/clay-series/manifests/adam.json");
});

// The reconciler writes the same fact somewhere else. On 2026-12-26 row 73208a63 carried a complete
// tie at the top of metadata - path, file sha256 and the manifest commit - and this function
// returned "", so the verse gate held the film on every tick for a fact the row stated plainly.
// A gate written against one writer's habits rather than against the data refuses correct work.
test("the manifest path is read wherever a writer put it, not only inside the approval", () => {
  assert.equal(
    clayManifestPathForItem({ metadata: { manifestPath: "scripts/clay-series/manifests/ibrahim.json" } }),
    "scripts/clay-series/manifests/ibrahim.json",
    "a top-level manifestPath is the tie when nothing else states one",
  );
  assert.equal(
    clayManifestPathForItem({
      metadata: { manifestTie: { manifestPath: "scripts/clay-series/manifests/ibrahim.json", fileSha256: "d3d5" } },
    }),
    "scripts/clay-series/manifests/ibrahim.json",
    "the tie object is the third shape, and a reconciled row carries it",
  );
  assert.equal(
    clayManifestPathForItem({
      metadata: {
        manualEpisodeApproval: { manifestPath: "scripts/clay-series/manifests/adam.json" },
        manifestPath: "scripts/clay-series/manifests/ibrahim.json",
      },
    }),
    "scripts/clay-series/manifests/adam.json",
    "the approval wins: a stale top-level field must not drag a placed row back to an older manifest",
  );
  assert.equal(clayManifestPathForItem({ metadata: {} }), "", "a row that states no manifest is still held");
});

test("a gate run that printed REFUSED is a content verdict", () => {
  const verdict = classifyGateRun(
    Object.assign(new Error("Command failed: python3 verse_gate.py"), { code: 1 }),
    "",
    "REFUSED: list_without_gap_marker on الحجر ٢٦، ٢٨ (a2)\n1 of 13 verses are not the canonical ayah; refusing the film.\n",
  );
  assert.equal(verdict.verdict, "refuse");
  assert.equal(verdict.verdict === "refuse" ? verdict.reason : "", "REFUSED: list_without_gap_marker on الحجر ٢٦، ٢٨ (a2)");
});

test("a gate that exited 0 allows the film", () => {
  assert.deepEqual(classifyGateRun(null, "PASS: all 9 on-screen verses are the whole ayah they name.\n", ""), { verdict: "allow" });
});

test("python3 missing from the runner is an unavailable gate, not a refusal", () => {
  const verdict = classifyGateRun(Object.assign(new Error("spawn python3 ENOENT"), { code: "ENOENT" }), "", "");
  assert.equal(verdict.verdict, "unavailable");
  assert.match(verdict.verdict === "unavailable" ? verdict.reason : "", /python3 is not available/);
});

test("the twenty second timeout is an unavailable gate, not a refusal", () => {
  const verdict = classifyGateRun(
    Object.assign(new Error("Command failed: killed"), { killed: true, signal: "SIGTERM" }),
    "",
    "",
  );
  assert.equal(verdict.verdict, "unavailable");
  assert.match(verdict.verdict === "unavailable" ? verdict.reason : "", /20 seconds/);
});

test("a gate that died without printing anything is unavailable, and says what it printed", () => {
  const verdict = classifyGateRun(
    Object.assign(new Error("Command failed: python3 verse_gate.py --manifest x"), { code: 2 }),
    "",
    "Traceback (most recent call last):\nKeyError: 'cards'\n",
  );
  assert.equal(verdict.verdict, "unavailable");
  assert.match(verdict.verdict === "unavailable" ? verdict.reason : "", /KeyError/);
});

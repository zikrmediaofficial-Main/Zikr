import assert from "node:assert/strict";
import test from "node:test";

import {
  CLAY_CONTENT_TYPE,
  clayManifestPathForItem,
  publishRowThroughVerseGate,
  verseGateRefusalForItem,
} from "../../src/features/social/services/verse-gate-publish";

/**
 * The rule under test: a clay row whose manifest does not pass the verse gate makes no platform
 * call, and a row that is not clay publishes as it always did - in the same tick, with the earlier
 * sweep not involved at all.
 *
 * The incident this comes from: a gate that ran as a pre-claim sweep inside a try/catch could be
 * skipped by a row becoming due between the sweep and the claim, and could fail silently. So the
 * check that counts lives at the moment of publishing, and these cases prove the platform call is
 * never reached when it refuses.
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
  const outcome = await publishRowThroughVerseGate(CLAY_ROW, publisher.publish, async () => "Verse gate refused this film: REFUSED: fragment_without_marker on البقرة ٣٠ (a1)");

  assert.equal(outcome.attempted, false);
  assert.equal(publisher.calls.length, 0, "the platform must not be called when the gate refuses");
  assert.deepEqual(outcome.result, {
    ok: false,
    providerCallSkipped: true,
    verseGateBlocked: true,
    error: "Verse gate refused this film: REFUSED: fragment_without_marker on البقرة ٣٠ (a1)",
  });
});

test("a passing clay row publishes, and the outcome says it was attempted", async () => {
  const publisher = recordingPublisher();
  const outcome = await publishRowThroughVerseGate(CLAY_ROW, publisher.publish, async () => null);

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
    row.content_type === CLAY_CONTENT_TYPE ? "Verse gate held: this row does not name the manifest its film was built from." : null;

  const clayOutcome = await publishRowThroughVerseGate(CLAY_ROW, clay.publish, gate);
  const otherOutcome = await publishRowThroughVerseGate(NON_CLAY_ROW, other.publish, gate);

  assert.equal(clayOutcome.attempted, false);
  assert.equal(clay.calls.length, 0);
  assert.equal(otherOutcome.attempted, true);
  assert.equal(other.calls.length, 1, "a non-clay row must not be held by the clay gate");
});

test("a row that names no manifest is refused rather than passed", async () => {
  const refusal = await verseGateRefusalForItem({
    content_type: CLAY_CONTENT_TYPE,
    metadata: {},
  });
  assert.match(String(refusal), /does not name the manifest/);
});

test("a manifest path outside the manifests directory is refused, and the path is quoted", async () => {
  const refusal = await verseGateRefusalForItem({
    content_type: CLAY_CONTENT_TYPE,
    metadata: { manualEpisodeApproval: { manifestPath: "../../etc/passwd" } },
  });
  assert.match(String(refusal), /is not a path under/);
  assert.match(String(refusal), /\.\.\/\.\.\/etc\/passwd/);
});

test("a non-clay row is never gated, whatever its metadata says", async () => {
  const refusal = await verseGateRefusalForItem({ content_type: "quran_video", metadata: {} });
  assert.equal(refusal, null);
});

test("the manifest path is read from the approval, which is where the placement writes it", () => {
  assert.equal(clayManifestPathForItem(CLAY_ROW), "scripts/clay-series/manifests/adam.json");
  assert.equal(
    clayManifestPathForItem({ metadata: { manifestPath: "scripts/clay-series/manifests/adam.json" } }),
    "",
    "a top-level manifestPath is not the tie and must not be read as one",
  );
});

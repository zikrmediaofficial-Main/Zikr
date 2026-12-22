// A run's numbers used to live in a log that nobody opens - and, without a token, cannot be
// opened at all. On 2026-12-22 two insights runs failed with "3 provider failure(s)": which
// provider, how many rows it read, and what those reads returned were all in that log. The
// step summary puts the same numbers on the run page, and the point of this file is that the
// numbers are the real ones: a green run that read nothing must not render like a green run
// that read something.

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildRunStepSummary, writeRunStepSummary } from "../jobs/run-step-summary";
import {
  facebookReelPlays,
  facebookReelMetricsCarryValues,
} from "../../src/features/social/services/facebook-reels-insights";

// The shape that failed on 2026-12-22: three provider failures, no cause recorded.
const failingRun = {
  target: "insights",
  videos: {},
  sitePublishing: {},
  social: {},
  occasionReminders: {},
  insights: {
    facebookProfileSync: { configured: true, stale: false, error: null },
    facebookInsights: {
      configured: true,
      candidates: 4,
      fetched: 4,
      updated: 4,
      failed: 0,
      readWithValues: 3,
      samples: [{ videoId: "1652991022529924", plays: 190 }],
    },
    youtubeInsights: { configured: true, candidates: 6, fetched: 6, updated: 6, failed: 3, unplayable: 0 },
    failed: 3,
  },
  insightsFailed: 3,
  queueAlerts: { alerts: 0, delivered: 0 },
  durationMs: 41000,
};

const failing = buildRunStepSummary(failingRun);
assert.match(failing, /\| Insights provider failures \| 3 \|/);
assert.match(failing, /\| Facebook Reels \| 4 candidates, 4 fetched, 4 updated, 0 failed \|/);
assert.match(failing, /\| Facebook Reels reads with a positive value \| 3 \|/);
assert.match(failing, /1652991022529924: 190 plays/);
assert.match(failing, /\| YouTube public statistics \| 6 candidates, 6 fetched, 6 updated, 3 failed, 0 unplayable \|/);
assert.match(failing, /\| Causes \| none recorded \|/, "a failure with no recorded cause says so rather than inventing one");
assert.match(failing, /"insightsFailed": 3/, "the JSON block is the same object the worker logs");

// The month this broke looked exactly like a clean run: no failures, and nothing read.
const emptyRun = {
  target: "insights",
  insights: {
    facebookProfileSync: { configured: true, stale: false },
    facebookInsights: { configured: true, candidates: 0, fetched: 0, updated: 0, failed: 0, readWithValues: 0, samples: [] },
    youtubeInsights: { configured: true, candidates: 0, fetched: 0, updated: 0, failed: 0, unplayable: 0 },
    failed: 0,
  },
  insightsFailed: 0,
  durationMs: 900,
};
const empty = buildRunStepSummary(emptyRun);
assert.match(empty, /\| Facebook Reels reads with a positive value \| 0 \|/);
assert.match(empty, /\| Facebook Reels samples \| none recorded \|/);
assert.notEqual(empty, buildRunStepSummary(failingRun), "an empty green run must not render like a read one");

// A cause that is recorded is named in the summary, from the same sentence the run fails with.
const caused = buildRunStepSummary({
  target: "insights",
  insights: {
    facebookInsights: {
      configured: true,
      candidates: 2,
      fetched: 0,
      updated: 0,
      failed: 2,
      failureReasons: [{ code: "12", message: "singular statuses API is deprecated", count: 2 }],
    },
    failed: 2,
  },
  insightsFailed: 2,
});
assert.match(caused, /2x Facebook Reels code 12 \(singular statuses API is deprecated\)/);

// A target that does not run insights says so instead of rendering an empty insights table.
const videoRun = buildRunStepSummary({ target: "all", insights: null, insightsFailed: 0, durationMs: 5 });
assert.match(videoRun, /\| Insights \| not run in this target \|/);
assert.equal(buildRunStepSummary(null), "");

// A summary too large to be useful is cut where the numbers are, not in the middle of a fence.
const huge = buildRunStepSummary({
  target: "insights",
  insights: { failed: 0, facebookInsights: { configured: true, candidates: 1, fetched: 1, updated: 1, failed: 0, readWithValues: 1, samples: [{ videoId: "1", plays: 2 }] } },
  padding: "x".repeat(120_000),
});
assert.ok(huge.length <= 60_500, "the step summary stays under the runner's limit");
assert.match(huge, /only the insights section is shown/);
assert.match(huge, /"readWithValues": 1/);

// The writer appends to the runner's file when there is one, and never throws when there is not.
const directory = mkdtempSync(join(tmpdir(), "run-step-summary-"));
const summaryPath = join(directory, "summary.md");
writeFileSync(summaryPath, "existing step output\n");
assert.equal(writeRunStepSummary(failingRun, { GITHUB_STEP_SUMMARY: summaryPath } as unknown as NodeJS.ProcessEnv), true);
const written = readFileSync(summaryPath, "utf8");
assert.match(written, /^existing step output\n/);
assert.match(written, /## Background job run summary/);
assert.equal(writeRunStepSummary(failingRun, {} as unknown as NodeJS.ProcessEnv), false);
assert.equal(
  writeRunStepSummary(failingRun, { GITHUB_STEP_SUMMARY: join(directory, "missing", "summary.md") } as unknown as NodeJS.ProcessEnv),
  false,
  "an unwritable summary path is reported and swallowed, never thrown into the run's verdict",
);

// The play count is read from the metrics the provider actually sends.
assert.equal(facebookReelPlays({ fb_reels_total_plays: 190, blue_reels_play_count: 12 }), 190);
assert.equal(facebookReelPlays({ blue_reels_play_count: 12 }), 12);
assert.equal(facebookReelPlays({ post_video_followers: 3 }), null);
assert.equal(facebookReelMetricsCarryValues({ fb_reels_total_plays: 0, post_video_followers: 0 }), false);
assert.equal(facebookReelMetricsCarryValues({ fb_reels_total_plays: 0, post_video_followers: 3 }), true);
assert.equal(facebookReelMetricsCarryValues({}), false);

console.log("run-step-summary: a run carries its own numbers, and an empty green run cannot hide among them");

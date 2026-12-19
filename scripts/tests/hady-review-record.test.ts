/**
 * One approval covers one episode.
 *
 * The season used to have a single `HADY_REVIEW` constant: recording it approved all eight scripts at
 * once, so a reviewer who read three was attesting to eight, and nothing said which text they had seen.
 * These are the properties that make the replacement a per-episode record rather than a smaller
 * all-or-nothing switch.
 *
 * This file is about the HUMAN half of that record: a person who reads a week records it here, and a
 * machine may not be written down as that person. The gate's half - the approval it produces for a
 * week it measured, with what was and was not checked - is scripts/tests/hady-verification-gate.test.ts.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { HADY_EPISODE_REVIEWS, HADY_EPISODES, type HadyEpisodeReviewRecord } from "../../src/features/videos/data/hady-episodes";
import { hadyScriptSha256, type EpisodeSegment } from "../../src/features/videos/shows/episode-contract";
import { resolveHadyEpisodeReview } from "../../src/features/videos/services/hady-episode-review";

const segmentsOf = (week: number): EpisodeSegment[] => {
  const episode = HADY_EPISODES.find((item) => item.week === week);
  assert.ok(episode, "week " + week + " exists in the season");
  return (["hook", "advice", "story", "reflection", "closing"] as const).map((id, index) => ({
    id,
    text: episode[id],
    ...(index === 2 ? { sourceRefs: [{ kind: episode.sourceKind, reference: episode.sourceId, verified: true }] } : {}),
  }));
};
const sourceOf = (week: number) => HADY_EPISODES.find((item) => item.week === week)!.sourceId;

const recordFor = (week: number, overrides: Partial<HadyEpisodeReviewRecord> = {}): HadyEpisodeReviewRecord => ({
  week,
  reviewer: "mohamed",
  reviewedAt: "2026-12-17T09:00:00.000Z",
  shown: {
    scriptSha256: hadyScriptSha256(segmentsOf(week)),
    artifact: "week " + week + " review document",
    sourceId: sourceOf(week),
  },
  ...overrides,
});

// --- nothing is approved by default ---

assert.equal(HADY_EPISODE_REVIEWS.length, 0, "the season ships with no approval recorded");
for (const week of [1, 2, 3, 4, 5, 6, 7, 8]) {
  const verdict = resolveHadyEpisodeReview(HADY_EPISODE_REVIEWS, week, segmentsOf(week), sourceOf(week));
  assert.equal(verdict.approved, false, "week " + week + " must not render while nothing is approved");
}

// --- one record approves one episode, and only that one ---

const week1Only = [recordFor(1)];
const approved1 = resolveHadyEpisodeReview(week1Only, 1, segmentsOf(1), sourceOf(1));
assert.equal(approved1.approved, true, "week 1 with its own record is approved");
if (approved1.approved) {
  assert.equal(approved1.review.reviewer, "mohamed");
  assert.equal(approved1.review.shown.sourceId, sourceOf(1), "and the approval carries what was shown");
  assert.equal(approved1.review.shown.scriptSha256, hadyScriptSha256(segmentsOf(1)));
}
const week2WithWeek1Approved = resolveHadyEpisodeReview(week1Only, 2, segmentsOf(2), sourceOf(2));
assert.equal(week2WithWeek1Approved.approved, false, "approving week 1 must not approve week 2");
if (!week2WithWeek1Approved.approved) assert.match(week2WithWeek1Approved.reason, /no review record names week 2/);

// A record for a week that does not exist approves nothing either.
const strayRecord: HadyEpisodeReviewRecord = { ...recordFor(1), week: 9 };
assert.equal(resolveHadyEpisodeReview([strayRecord], 1, segmentsOf(1), sourceOf(1)).approved, false);

// --- an approval stops covering the episode when the text or the source changes ---

const editedSegments = segmentsOf(1).map((segment, index) =>
  index === 1 ? { ...segment, text: segment.text + " وزيادة" } : segment,
);
const edited = resolveHadyEpisodeReview(week1Only, 1, editedSegments, sourceOf(1));
assert.equal(edited.approved, false, "editing the script voids the approval instead of inheriting it");
if (!edited.approved) assert.match(edited.reason, /has changed since it was approved/);

const otherSource = resolveHadyEpisodeReview(week1Only, 1, segmentsOf(1), "quran:2:255");
assert.equal(otherSource.approved, false, "an approval for one source cannot release a different one");
if (!otherSource.approved) assert.match(otherSource.reason, /different source/);

const digestless = resolveHadyEpisodeReview(
  [recordFor(1, { shown: { scriptSha256: "not-a-digest", artifact: "doc", sourceId: sourceOf(1) } })],
  1,
  segmentsOf(1),
  sourceOf(1),
);
assert.equal(digestless.approved, false, "a record with no real digest approves nothing");

// --- a machine cannot approve a religious script ---

const bySystem = resolveHadyEpisodeReview([recordFor(1, { reviewer: "system:zikr-video-factory" })], 1, segmentsOf(1), sourceOf(1));
assert.equal(bySystem.approved, false, "automated QA cannot stand in for the human reviewer");
if (!bySystem.approved) assert.match(bySystem.reason, /names no human reviewer/);

const blankReviewer = resolveHadyEpisodeReview([recordFor(1, { reviewer: "   " })], 1, segmentsOf(1), sourceOf(1));
assert.equal(blankReviewer.approved, false, "a blank name is not a reviewer");

const badTime = resolveHadyEpisodeReview([recordFor(1, { reviewedAt: "yesterday-ish" })], 1, segmentsOf(1), sourceOf(1));
assert.equal(badTime.approved, false, "a review needs a time that can be checked");

// --- the season-wide switch is gone from the code that could act on it ---

const data = readFileSync("src/features/videos/data/hady-episodes.ts", "utf8");
assert.ok(!/export const HADY_REVIEW\b/.test(data), "the single approval constant is gone, not merely nulled");
const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
assert.ok(!worker.includes("HADY_REVIEW"), "and the worker no longer reads it");
assert.match(
  worker,
  /approveHadyEpisodeForRender\(\{/,
  "the worker asks the gate for the episode's own record, one week at a time",
);
assert.match(worker, /humanReviews: HADY_EPISODE_REVIEWS/, "and a human review for that week, when one exists, is folded in");

console.log("hady review record: one approval, one episode, and it names the text it approved.");

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decideDeploy, publishedCountFromLog, servesMainTip } from "../ci/rebuild-after-publish.mjs";

const publisherWorkflow = readFileSync(".github/workflows/publish-social.yml", "utf8");

// --- reading the publisher's own count ---------------------------------------
assert.equal(
  publishedCountFromLog('[publish-site-content] {"batchSize":20,"claimed":0,"published":0}'),
  0,
  "a quiet publisher run publishes nothing",
);
assert.equal(
  publishedCountFromLog('noise\n[publish-site-content] {"batchSize":20,"claimed":3,"published":3}\n'),
  3,
  "the published count is read from the publisher's own line",
);
assert.equal(
  publishedCountFromLog(
    '[publish-site-content] {"batchSize":20,"published":1}\n[publish-site-content] {"batchSize":20,"published":4}',
  ),
  4,
  "the last reported count wins",
);
assert.equal(publishedCountFromLog(""), 0, "an empty log is nothing published");
assert.equal(publishedCountFromLog("[publish-site-content] not json"), 0, "a malformed line is not a count");

// --- the deploy decision ------------------------------------------------------
const clean = [{ id: 1, status: "completed", conclusion: "success" }];

assert.equal(
  decideDeploy({ published: 0, deploys: clean, servedSha: "a".repeat(40), mainTip: "b".repeat(40), currentSha: "b".repeat(40) }).action,
  "alarm",
  "production differing from main is an alarm even when the last completed deploy succeeded and nothing was published",
);
const alreadyReportedMainDifference = decideDeploy({
  published: 0,
  deploys: clean,
  servedSha: "a".repeat(40),
  mainTip: "b".repeat(40),
  currentSha: "b".repeat(40),
  previousRun: { id: 101, status: "completed", conclusion: "failure", head_sha: "b".repeat(40), created_at: "2026-12-02T03:00:00Z" },
});
assert.equal(alreadyReportedMainDifference.action, "skip", "the same production/main difference is not alarmed on every publisher tick");
assert.equal(alreadyReportedMainDifference.alreadyReported, true);
assert.match(alreadyReportedMainDifference.reason, /already reported/);
assert.match(publisherWorkflow, /permissions:\n\s+# This job reads run history AND dispatches deploy-cloudflare\.yml; actions: read alone breaks the dispatch\.\n\s+actions: write\n\s+contents: read/);
assert.match(publisherWorkflow, /PUBLISHER_WORKFLOW:\s*publish-social\.yml/);

assert.deepEqual(
  decideDeploy({ published: 0, deploys: clean }).action,
  "skip",
  "nothing published means nothing to rebuild when production matches main",
);

assert.equal(
  decideDeploy({ published: 3, deploys: clean }).action,
  "dispatch",
  "published content and a clean deploy history means rebuild",
);

// The test used to be "is a deploy running at all", and on 2026-12-18 that question cost a film its
// place on /videos: a deploy of an OLDER commit was building when the catalog row published, the
// rebuild was refused, and nothing ever dispatched one. The question that matters is TIME: a deploy
// carries a publish only if it STARTED after the publish was written. "Same commit, so it is covered"
// is also wrong - a same-commit deploy that started before the row existed read a database without it.
const SHA = "a".repeat(40);
const PUBLISHED_AT = "2026-12-18T06:21:59Z";
const BEFORE = "2026-12-18T06:10:00Z";
const AFTER = "2026-12-18T06:25:00Z";
const buildingBefore = [{ id: 9, status: "in_progress", conclusion: null, head_sha: SHA, created_at: BEFORE }, ...clean];
const buildingAfter = [{ id: 9, status: "in_progress", conclusion: null, head_sha: SHA, created_at: AFTER }, ...clean];

assert.equal(
  decideDeploy({ published: 3, deploys: buildingBefore, publishedAt: PUBLISHED_AT }).action,
  "dispatch",
  "a deploy that started BEFORE the publish cannot carry it, even on the same commit",
);
assert.equal(
  decideDeploy({ published: 3, deploys: buildingBefore, publishedAt: PUBLISHED_AT }).behindInflight,
  true,
  "and the summary says it was dispatched behind a running deploy rather than instead of one",
);
assert.equal(
  decideDeploy({ published: 3, deploys: buildingAfter, publishedAt: PUBLISHED_AT }).action,
  "skip",
  "a deploy that started AFTER the publish reads the database with the row in it",
);
assert.match(
  decideDeploy({ published: 3, deploys: buildingAfter, publishedAt: PUBLISHED_AT }).reason,
  /after the publish/,
  "and the skip names the time it trusted, so the decision can be checked",
);
assert.equal(
  decideDeploy({ published: 3, deploys: [{ id: 9, status: "in_progress", conclusion: null }, ...clean], publishedAt: PUBLISHED_AT }).action,
  "dispatch",
  "a running deploy with no readable timestamps cannot prove coverage, so the rebuild is dispatched",
);
assert.equal(
  decideDeploy({ published: 0, deploys: buildingAfter, publishedAt: PUBLISHED_AT }).action,
  "skip",
  "a quiet tick during a running deploy is still a skip",
);

// A queued deploy has not read the database yet, so it carries the publish - but the same time test
// applies, and this pair is the one that matters for the queued case.
const queuedAfter = [{ id: 8, status: "queued", conclusion: null, created_at: AFTER }, ...clean];
const queuedBefore = [{ id: 8, status: "queued", conclusion: null, created_at: BEFORE }, ...clean];
assert.equal(
  decideDeploy({ published: 3, deploys: queuedAfter, publishedAt: PUBLISHED_AT }).action,
  "skip",
  "a deploy queued after the publish is not doubled",
);
assert.equal(
  decideDeploy({ published: 3, deploys: queuedBefore, publishedAt: PUBLISHED_AT }).action,
  "dispatch",
  "a deploy queued before the publish is not trusted to carry it",
);

// A failed deploy: loud the first time, never retried, never repeated every tick.
const failed = [
  { id: 7, status: "completed", conclusion: "failure", created_at: "2026-12-07T06:48:41Z", updated_at: "2026-12-07T07:02:00Z" },
  ...clean,
];
const firstDetection = decideDeploy({ published: 0, deploys: failed, previousRun: null });
assert.equal(firstDetection.action, "alarm", "the first sight of a failed deploy is loud");
assert.match(firstDetection.reason, /not retrying/);
assert.equal(firstDetection.alreadyReported, false);

const alreadyReported = decideDeploy({
  published: 0,
  deploys: failed,
  previousRun: { id: 100, status: "completed", conclusion: "failure", created_at: "2026-12-07T07:10:00Z" },
});
assert.equal(alreadyReported.action, "skip", "a failure already reported is not repeated every tick");

const newPublishWhileBroken = decideDeploy({
  published: 2,
  deploys: failed,
  previousRun: { id: 100, status: "completed", conclusion: "failure", created_at: "2026-12-07T07:10:00Z" },
});
assert.equal(newPublishWhileBroken.action, "alarm", "new content waiting on a broken deploy is loud again");
assert.equal(newPublishWhileBroken.alreadyReported, true);

// A previous run that started before the deploy failed cannot have reported it.
const previousRunBeforeFailure = decideDeploy({
  published: 0,
  deploys: failed,
  previousRun: { id: 99, status: "completed", conclusion: "success", created_at: "2026-12-07T06:30:00Z" },
});
assert.equal(previousRunBeforeFailure.action, "alarm", "a run from before the failure has not reported it");

// Never dispatch while the last deploy failed, whatever else is true.
for (const published of [0, 1, 5]) {
  assert.notEqual(
    decideDeploy({ published, deploys: failed, previousRun: null }).action,
    "dispatch",
    "a failed deploy is never retried from a publisher tick",
  );
}

assert.equal(
  decideDeploy({ published: 3, deploys: [] }).action,
  "dispatch",
  "no deploy history at all is not a failure",
);

// An older failure that a later success superseded is not an alarm.
assert.equal(
  decideDeploy({
    published: 2,
    deploys: [
      { id: 5, status: "completed", conclusion: "success" },
      { id: 4, status: "completed", conclusion: "failure" },
    ],
  }).action,
  "dispatch",
  "a superseded failure does not block or alarm",
);

// --- a cancelled run is not a failed deploy -----------------------------------
// The deploy workflow cancels runs whose head is no longer main's tip, so the newest completed run
// is often "cancelled" while the deploy that shipped finished green. That is not a failure and it
// must not stop the publisher: on 13 December it failed the architecture gate on branches whose
// only sin was being pushed after a burst of merges.
const cancelledOnTop = [
  { id: 12, status: "completed", conclusion: "cancelled", created_at: "2026-12-13T01:23:06Z" },
  ...clean,
];
assert.equal(
  decideDeploy({ published: 3, deploys: cancelledOnTop }).action,
  "dispatch",
  "a cancelled run above a successful deploy is not a failure",
);
const skippedOnTop = [
  { id: 13, status: "completed", conclusion: "skipped", created_at: "2026-12-13T01:24:06Z" },
  ...clean,
];
assert.equal(
  decideDeploy({ published: 3, deploys: skippedOnTop }).action,
  "dispatch",
  "a freshness skip above a successful deploy is not a failure either",
);
const cancelledAboveFailure = [
  { id: 14, status: "completed", conclusion: "cancelled", created_at: "2026-12-13T01:25:06Z" },
  { id: 7, status: "completed", conclusion: "failure", created_at: "2026-12-07T06:48:41Z", updated_at: "2026-12-07T07:02:00Z" },
  ...clean,
];
assert.equal(
  decideDeploy({ published: 0, deploys: cancelledAboveFailure, previousRun: null }).action,
  "alarm",
  "a real failure under a cancelled run is still an alarm",
);


// --- a red run whose deploy landed is not a stale site ------------------------
//
// On 2026-12-19 the deploy of b4d51ec5 landed and was verified by hand; the run was red because a
// contrast sweep was killed by its own timeout after 21 clean pages. The publisher refused every
// tick on the run's colour while the site was correct, and content stopped for it. The question it
// means is "is production serving what main has", so that is the question it asks.

assert.equal(servesMainTip({ servedSha: "b4d51ec5aaaa" + "1".repeat(28), mainTip: "b4d51ec5aaaa" + "2".repeat(28) }), true, "commits that agree on the short sha are the same commit");
assert.equal(servesMainTip({ servedSha: "aaaa1111bbbb", mainTip: "b4d51ec5bbbb" }), false, "a different commit is not main's tip");
assert.equal(servesMainTip({ servedSha: null, mainTip: "b4d51ec5" }), false, "an unread served commit is not evidence of anything");
assert.equal(servesMainTip({ servedSha: "b4d51ec5", mainTip: null }), false, "an unread main tip is not evidence of anything");

const redButDeployed = decideDeploy({
  published: 3,
  deploys: failed,
  servedSha: "b4d51ec5aaaa" + "1".repeat(28),
  mainTip: "b4d51ec5aaaa" + "2".repeat(28),
});
assert.equal(redButDeployed.action, "dispatch", "a publish still needs a rebuild when production serves main's tip on a red run");
assert.equal(redButDeployed.deployedDespiteRed, true, "the decision must record that the deploy landed despite the red run");
assert.match(redButDeployed.reason, /production serves main's tip/, "the reason must name the evidence, not the run's colour");

const redButDeployedNothingPublished = decideDeploy({
  published: 0,
  deploys: failed,
  servedSha: "b4d51ec5aaaa" + "1".repeat(28),
  mainTip: "b4d51ec5aaaa" + "2".repeat(28),
});
assert.equal(redButDeployedNothingPublished.action, "skip", "nothing published and the site is current: nothing to do, and no alarm");

const redAndBehind = decideDeploy({
  published: 3,
  deploys: failed,
  servedSha: "aaaa1111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  mainTip: "b4d51ec5bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
});
assert.equal(redAndBehind.action, "alarm", "a red run with production behind main is a real stale site and stays loud");
assert.match(redAndBehind.reason, /production serves aaaa1111/, "the alarm must name what production serves");
assert.match(redAndBehind.reason, /main is at b4d51ec5/, "the alarm must name main's tip, so the reader does not have to go and find out");

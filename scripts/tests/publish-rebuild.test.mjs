import assert from "node:assert/strict";
import { decideDeploy, publishedCountFromLog } from "../ci/rebuild-after-publish.mjs";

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

assert.deepEqual(
  decideDeploy({ published: 0, deploys: clean }).action,
  "skip",
  "nothing published means nothing to rebuild",
);

assert.equal(
  decideDeploy({ published: 3, deploys: clean }).action,
  "dispatch",
  "published content and a clean deploy history means rebuild",
);

// This assertion used to read "skip". It was corrected on 2026-12-17: skipping a publish that
// happened while a build was already running is the silent-failure shape. The build may have read
// the database before the publish, the queue item is already claimed so the next tick reports
// published=0 and calls the site current, and the publisher stays green while the page is stale.
// A deploy is still never stacked - the alarm dispatches nothing - but the run now says so.
const running = [{ id: 9, status: "in_progress", conclusion: null }, ...clean];
assert.equal(
  decideDeploy({ published: 3, deploys: running }).action,
  "alarm-inflight",
  "a publish during a running build is loud, not a silent skip",
);
assert.match(decideDeploy({ published: 3, deploys: running }).reason, /already building/);
assert.equal(
  decideDeploy({ published: 0, deploys: running }).action,
  "skip",
  "a quiet tick during a running deploy is still a skip",
);

const queued = [{ id: 8, status: "queued", conclusion: null }, ...clean];
assert.equal(
  decideDeploy({ published: 3, deploys: queued }).action,
  "skip",
  "a queued deploy is not doubled either",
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


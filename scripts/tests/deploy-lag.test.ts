// The condition is "is production behind main", not "did the last run ship". On 2026-12-22 every
// colour-based reading failed within one day: a red run that had shipped, a green run that had not, a
// cancelled run that shipped everything, and a half deploy that skipped two Workers. None of those
// can change what the site serves, which is why the difference is the trigger and the run's shipment
// is only the explanation.
//
// The grace matters as much as the difference: a deploy in flight looks exactly like a lag, and main
// moves every few minutes on a busy day, so the clock must key on the SERVED commit and not on main.

import assert from "node:assert/strict";
import { evaluateDeployLag, planDeployLagPersistence, readServedCommit, DEPLOY_LAG_GRACE_MS } from "../../src/features/social/services/deploy-lag";

const SERVED = "cde3c7b363bd5c0629564913dadfb813a4632673";
const MAIN = "1e68d73a94d4b0558f9e96de8aba7ffa0bbb22f9";
const NOW = Date.parse("2026-12-22T13:20:00Z");

// What the site actually answered at 2026-12-22T13:08:23Z.
assert.equal(readServedCommit({ ok: true, commit: SERVED }), SERVED);
assert.equal(readServedCommit({ commit: "abc1234" }), "abc1234", "a short sha is still a sha");
assert.equal(readServedCommit({ commit: "" }), null);
assert.equal(readServedCommit({ commit: "not-a-sha" }), null);
assert.equal(readServedCommit(null), null);
assert.equal(readServedCommit("nonsense"), null);

// Production serving main's head is the clear state, and it clears the stored grace.
const clear = evaluateDeployLag({ servedCommit: MAIN, mainCommit: MAIN, previous: { servedCommit: SERVED, firstSeenAt: "2026-12-22T10:00:00Z" }, now: NOW });
assert.equal(clear.behind, false);
assert.equal(clear.report, false);
assert.equal(clear.state, null, "catching up clears the stored state");

// The first sighting is behind, but inside the grace: no issue yet, and the clock starts.
const firstSight = evaluateDeployLag({ servedCommit: SERVED, mainCommit: MAIN, previous: null, now: NOW });
assert.equal(firstSight.behind, true);
assert.equal(firstSight.report, false, "a deploy in flight is not a lag yet");
assert.deepEqual(firstSight.state, { servedCommit: SERVED, firstSeenAt: new Date(NOW).toISOString() });

// Still serving the same commit, now past the grace: report.
const persisted = evaluateDeployLag({
  servedCommit: SERVED,
  mainCommit: MAIN,
  previous: { servedCommit: SERVED, firstSeenAt: new Date(NOW - DEPLOY_LAG_GRACE_MS - 60_000).toISOString() },
  now: NOW,
});
assert.equal(persisted.behind, true);
assert.equal(persisted.report, true, "a lag older than the grace is reported");
assert.match(persisted.reason, /minute/);

// THE CASE THAT MATTERS: main moves while production stays where it is. The clock must not restart,
// or a busy day would never report a lag at all.
const mainMoved = evaluateDeployLag({
  servedCommit: SERVED,
  mainCommit: "9999999999999999999999999999999999999999",
  previous: { servedCommit: SERVED, firstSeenAt: new Date(NOW - DEPLOY_LAG_GRACE_MS - 60_000).toISOString() },
  now: NOW,
});
assert.equal(mainMoved.report, true, "main advancing does not reset the clock");
assert.equal(mainMoved.firstSeenAt, new Date(NOW - DEPLOY_LAG_GRACE_MS - 60_000).toISOString());

// Production moving to a different commit restarts the clock: it deployed something, just not main.
const servedMoved = evaluateDeployLag({
  servedCommit: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  mainCommit: MAIN,
  previous: { servedCommit: SERVED, firstSeenAt: new Date(NOW - 3 * 60 * 60 * 1000).toISOString() },
  now: NOW,
});
assert.equal(servedMoved.report, false, "a new served commit is a new situation, not the old lag");
assert.equal(servedMoved.firstSeenAt, new Date(NOW).toISOString());

// Unreadable on either side: not a lag, not a pass, and the stored grace is left alone so a failed
// read cannot erase a real lag.
const unknownMain = evaluateDeployLag({ servedCommit: SERVED, mainCommit: null, previous: { servedCommit: SERVED, firstSeenAt: "2026-12-22T10:00:00Z" }, now: NOW });
assert.equal(unknownMain.behind, false);
assert.equal(unknownMain.report, false);
assert.deepEqual(unknownMain.state, { servedCommit: SERVED, firstSeenAt: "2026-12-22T10:00:00Z" });
const unknownServed = evaluateDeployLag({ servedCommit: null, mainCommit: MAIN, previous: null, now: NOW });
assert.equal(unknownServed.report, false);
assert.match(unknownServed.reason, /could not be read/);

// A corrupt stored timestamp starts the clock fresh rather than reporting a lag of decades.
const corrupt = evaluateDeployLag({ servedCommit: SERVED, mainCommit: MAIN, previous: { servedCommit: SERVED, firstSeenAt: "not a date" }, now: NOW });
assert.equal(corrupt.firstSeenAt, new Date(NOW).toISOString());

// WHAT HAPPENS TO THE STORED GRACE, which is the other half of "unreadable does not clear".
//
// The first draft treated an unreadable state store as a first sighting, so a real lag would write a
// fresh firstSeenAt on every run and never outlast its grace - a guard that goes quiet because its
// own store is unreachable, which is the same defect as a deploy that reports nothing shipped.
const storeUnreadable = planDeployLagPersistence({ verdict: firstSight, stateReadable: false, hasStoredState: false });
assert.equal(storeUnreadable.write, undefined, "an unreadable store must not start a new clock");
assert.equal(storeUnreadable.loud, true, "a run that cannot tell how long production has been behind must not end green");
assert.match(storeUnreadable.note ?? "", /could not be read/);

const storeUnreadableAndCurrent = planDeployLagPersistence({ verdict: clear, stateReadable: false, hasStoredState: true });
assert.equal(storeUnreadableAndCurrent.write, undefined, "nor may it clear one");
assert.equal(storeUnreadableAndCurrent.loud, false, "being unable to read the store while production is current is not an alarm");

const readableBehind = planDeployLagPersistence({ verdict: firstSight, stateReadable: true, hasStoredState: false });
assert.deepEqual(readableBehind.write, firstSight.state, "a readable store records the first sighting");
assert.equal(readableBehind.loud, false);

const readableCaughtUp = planDeployLagPersistence({ verdict: clear, stateReadable: true, hasStoredState: true });
assert.equal(readableCaughtUp.write, null, "catching up clears the stored state");

const readableCaughtUpWithNothingStored = planDeployLagPersistence({ verdict: clear, stateReadable: true, hasStoredState: false });
assert.equal(readableCaughtUpWithNothingStored.write, undefined, "nothing stored, nothing to clear");

console.log("deploy lag: production behind main, and only once it has stayed behind");

// The rule that turns "did this run" into a verdict, exercised without a network.
//
// An .mjs test, not a .ts one: the script under test is plain ESM that a workflow runs with `node`,
// and a TypeScript test importing an undeclared .mjs is a TS7016 in this project's strict config.
// A declaration file was the first attempt; it has to be .d.mts to be found beside an .mjs, and the
// build then parsed it as JavaScript. A plain .mjs test has neither problem.
//
// The failure this exists for: on 2026-12-18 the Supabase production health gate last ran at
// 18:04:03Z and nothing said anything for three and a half hours. A monitor that has stopped and a
// monitor that has found nothing wrong both produce no output, and the absence read as health.

import assert from "node:assert/strict";
import { ensureHeartbeatBranch, parseHeartbeat, staleness } from "../heartbeat.mjs";

const now = Date.parse("2026-12-18T21:30:00Z");
const record = (lastRunAt) => JSON.stringify({ name: "gate", lastRunAt, runId: "1" });

// A missing heartbeat is stale. It is not "healthy because nothing failed": a check that cannot
// read the evidence has failed to look, and failing to look is the failure this rule is about.
assert.deepEqual(staleness(null, now, 90), { stale: true, ageMinutes: null, reason: "no heartbeat has ever been written" });

// Unreadable is stale too, and the reason says which way it was unreadable.
assert.equal(staleness("not json", now, 90).stale, true);
assert.equal(staleness("not json", now, 90).reason, "the heartbeat file is not JSON");
assert.equal(staleness(JSON.stringify({ name: "gate" }), now, 90).reason, "the heartbeat carries no readable lastRunAt");

// Fresh: twenty minutes against a ninety-minute allowance.
const fresh = staleness(record("2026-12-18T21:10:00Z"), now, 90);
assert.equal(fresh.stale, false);
assert.equal(fresh.ageMinutes, 20);

// Stale: the same day's real gap - three and a half hours against a ninety-minute allowance.
const stale = staleness(record("2026-12-18T18:04:03Z"), now, 90);
assert.equal(stale.stale, true);
assert.equal(stale.ageMinutes, 205);
assert.match(String(stale.reason), /205 minutes ago/);

// The boundary is inclusive of the allowance: exactly at it is not yet a finding, one minute past
// it is. A threshold that fires early teaches people to widen it.
assert.equal(staleness(record("2026-12-18T20:00:00Z"), now, 90).stale, false, "exactly at the allowance is still fresh");
assert.equal(staleness(record("2026-12-18T19:59:00Z"), now, 90).stale, true, "one minute past it is stale");

// A clock skew that puts the last run in the future does not read as stale; it reads as fresh,
// and the age is what it is.
const skewed = staleness(record("2026-12-18T21:40:00Z"), now, 90);
assert.equal(skewed.stale, false);

// parseHeartbeat keeps the record so a watchdog can name the run it last saw.
const parsed = parseHeartbeat(record("2026-12-18T21:00:00Z"));
assert.equal(parsed.ok, true);
assert.equal(parsed.record.runId, "1");

const response = (status, value = {}) => new Response(JSON.stringify(value), { status });
const headers = { authorization: "Bearer test-token", accept: "application/vnd.github+json" };

// An existing heartbeat ref is left alone; no main lookup or ref creation is attempted.
const existingBranchCalls = [];
await ensureHeartbeatBranch({
  repository: "zikrmediaofficial-Main/Zikr",
  accessToken: "test-token",
  request: async (url, init = {}) => {
    existingBranchCalls.push({ url, init });
    if (url.endsWith("/git/ref/heads/ops/heartbeat")) return response(200, { ref: "refs/heads/ops/heartbeat" });
    throw new Error(`unexpected request for an existing branch: ${url}`);
  },
});
assert.equal(existingBranchCalls.length, 1);
assert.deepEqual(existingBranchCalls[0].init.headers, headers);

// A deleted heartbeat ref is restored from main before the contents API writes its file.
const restoreCalls = [];
await ensureHeartbeatBranch({
  repository: "zikrmediaofficial-Main/Zikr",
  accessToken: "test-token",
  request: async (url, init = {}) => {
    restoreCalls.push({ url, init });
    if (url.endsWith("/git/ref/heads/ops/heartbeat")) return response(404);
    if (url.endsWith("/git/ref/heads/main")) return response(200, { object: { sha: "main-commit-sha" } });
    if (url.endsWith("/git/refs")) return response(201);
    throw new Error(`unexpected request: ${url}`);
  },
});
assert.equal(restoreCalls.length, 3);
assert.deepEqual(restoreCalls[0].init.headers, headers);
assert.equal(restoreCalls[2].init.method, "POST");
assert.deepEqual(JSON.parse(restoreCalls[2].init.body), {
  ref: "refs/heads/ops/heartbeat",
  sha: "main-commit-sha",
});

// If another writer restores the ref between our GET and POST, accept only the confirmed ref.
let raceBranchReads = 0;
await ensureHeartbeatBranch({
  repository: "zikrmediaofficial-Main/Zikr",
  accessToken: "test-token",
  request: async (url) => {
    if (url.endsWith("/git/ref/heads/ops/heartbeat")) {
      raceBranchReads += 1;
      return response(raceBranchReads === 1 ? 404 : 200);
    }
    if (url.endsWith("/git/ref/heads/main")) return response(200, { object: { sha: "main-commit-sha" } });
    if (url.endsWith("/git/refs")) return response(422, { message: "Reference already exists" });
    throw new Error(`unexpected request: ${url}`);
  },
});
assert.equal(raceBranchReads, 2);

// An authorization or API failure is not treated as a missing branch and must remain visible.
await assert.rejects(
  ensureHeartbeatBranch({
    repository: "zikrmediaofficial-Main/Zikr",
    accessToken: "test-token",
    request: async () => response(403, { message: "forbidden" }),
  }),
  /checking the heartbeat branch answered 403/,
);

console.log("heartbeat: a missing or unreadable heartbeat is stale, and the allowance is a threshold rather than a guess");

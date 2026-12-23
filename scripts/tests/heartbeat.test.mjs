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


const originalFetch = globalThis.fetch;
const originalRepo = process.env.GITHUB_REPOSITORY;
const originalToken = process.env.GH_TOKEN;
process.env.GITHUB_REPOSITORY = "zikrmediaofficial-Main/Zikr";
process.env.GH_TOKEN = "test-token";

try {
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : null });
    if (url.endsWith("/git/ref/heads/ops%2Fheartbeat")) return new Response("missing", { status: 404 });
    if (url.endsWith("/git/ref/heads/main")) return new Response(JSON.stringify({ object: { sha: "a".repeat(40) } }), { status: 200 });
    if (url.endsWith("/git/refs") && init.method === "POST") return new Response("created", { status: 201 });
    throw new Error("Unexpected heartbeat API request: " + url);
  };
  await ensureHeartbeatBranch();
  assert.deepEqual(calls.map((call) => call.method), ["GET", "GET", "POST"]);
  assert.equal(calls[2].body.ref, "refs/heads/ops/heartbeat");
  assert.equal(calls[2].body.sha, "a".repeat(40));

  const raceCalls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    raceCalls.push({ url, method: init.method ?? "GET" });
    if (url.endsWith("/git/ref/heads/ops%2Fheartbeat")) {
      return raceCalls.filter((call) => call.url.endsWith("/git/ref/heads/ops%2Fheartbeat")).length === 1
        ? new Response("missing", { status: 404 })
        : new Response(JSON.stringify({ ref: "refs/heads/ops/heartbeat" }), { status: 200 });
    }
    if (url.endsWith("/git/ref/heads/main")) return new Response(JSON.stringify({ object: { sha: "b".repeat(40) } }), { status: 200 });
    if (url.endsWith("/git/refs") && init.method === "POST") return new Response("already exists", { status: 422 });
    throw new Error("Unexpected race API request: " + url);
  };
  await ensureHeartbeatBranch();
  assert.deepEqual(raceCalls.map((call) => call.method), ["GET", "GET", "POST", "GET"]);
} finally {
  globalThis.fetch = originalFetch;
  if (originalRepo === undefined) delete process.env.GITHUB_REPOSITORY;
  else process.env.GITHUB_REPOSITORY = originalRepo;
  if (originalToken === undefined) delete process.env.GH_TOKEN;
  else process.env.GH_TOKEN = originalToken;
}

console.log("heartbeat: a missing or unreadable heartbeat is stale, and the allowance is a threshold rather than a guess");

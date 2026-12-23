/**
 * Proves both paths of scripts/ci/rebuild-after-publish.mjs end to end, with the
 * GitHub API stubbed: the skip path (nothing published, a deploy already running,
 * a failed deploy) must send no dispatch, and the dispatch path must send exactly
 * one workflow_dispatch to deploy-cloudflare.yml on main.
 *
 * decideDeploy's branches are covered by publish-rebuild.test.mjs; this file drives
 * main() itself, so the wiring in publish-site-content.yml is tested, not just the
 * decision function.
 */
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "publish-rebuild-"));
const logPath = join(dir, "publish.log");

process.env.GITHUB_REPOSITORY = "zikrmediaofficial-Main/Zikr";
// The visibility window is real seconds in production; the tests must not wait them out.
process.env.DISPATCH_VISIBILITY_DELAY_MS = "0";
process.env.GH_TOKEN = "test-token";
process.env.PUBLISH_LOG = logPath;
process.env.PUBLISHER_WORKFLOW = "publish-social.yml";
// The already-reported check compares the previous publisher run's head_sha against the current
// run's GITHUB_SHA. Without this the test inherits whatever the runner exported, and the
// comparison silently depends on the environment the gate happens to run in.
process.env.GITHUB_SHA = "d".repeat(40);
delete process.env.DRY_RUN;
delete process.env.GITHUB_STEP_SUMMARY;

const { main } = await import("../ci/rebuild-after-publish.mjs");

function stubGithub({
  deployRuns,
  startsRun = true,
  appearsOnRead = 1,
  servedSha = "a".repeat(40),
  mainTip = servedSha,
  publisherRuns = [],
  historyStatus = 200,
}) {
  // Counted after the dispatch only: the pre-dispatch read is the "newest before" baseline and
  // must not count towards the run becoming visible.
  let deployReadsAfterDispatch = 0;
  const calls = [];
  let dispatched = false;
  globalThis.fetch = async (url, init = {}) => {
    const href = String(url);
    const method = init.method ?? "GET";
    calls.push({ href, method, body: init.body ?? null });
    const json = (payload) =>
      new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json" } });
    if (href.includes("/dispatches")) {
      // A dispatch that GitHub accepts. `startsRun` decides whether a run actually appears,
      // which is the difference between "the request was accepted" and "a deploy is happening".
      dispatched = true;
      return new Response(null, { status: 204 });
    }
    if (href.includes("/api/health")) return json({ commit: servedSha });
    if (href.includes("/git/ref/heads/main")) return json({ object: { sha: mainTip } });
    if (href.includes("publish-social.yml/runs")) {
      return historyStatus === 200
        ? json({ workflow_runs: publisherRuns })
        : new Response("permission denied", { status: historyStatus });
    }
    if (href.includes("deploy-cloudflare.yml/runs")) {
      if (dispatched) deployReadsAfterDispatch += 1;
      // `appearsOnRead` models GitHub taking a moment to register a dispatched run: the run is
      // there from the Nth read after the dispatch onwards, and the earlier reads see the old list.
      const visible = dispatched && startsRun && deployReadsAfterDispatch >= appearsOnRead;
      const runs = visible
        ? [{ id: 4242, status: "queued", conclusion: null, html_url: "https://example/4242" }, ...deployRuns]
        : deployRuns;
      return json({ workflow_runs: runs });
    }
    if (href.includes("publish-site-content.yml/runs")) return json({ workflow_runs: [] });
    return json({});
  };
  return calls;
}

function quietConsole(fn) {
  const errors = [];
  const logs = [];
  const originalError = console.error;
  const originalLog = console.log;
  console.error = (...args) => errors.push(args.map(String).join(" "));
  console.log = (...args) => logs.push(args.map(String).join(" "));
  const restore = () => {
    console.error = originalError;
    console.log = originalLog;
  };
  return Promise.resolve(fn()).then(
    () => {
      restore();
      return { errors, logs };
    },
    (error) => {
      restore();
      throw error;
    },
  );
}

function writeLog(published) {
  writeFileSync(logPath, `noise line\n[publish-site-content] {"batchSize":20,"claimed":${published},"published":${published}}\n`);
}

const dispatches = calls => calls.filter(call => call.method === "POST" && call.href.includes("/dispatches"));

const clean = [{ id: 1, status: "completed", conclusion: "success", html_url: "https://example/1" }];

// 1. Nothing published: skip, no dispatch.
writeLog(0);
let calls = stubGithub({ deployRuns: clean });
await main();
assert.equal(dispatches(calls).length, 0, "a quiet publisher run must not dispatch a deploy");

// 2. Published content: exactly one dispatch, on main, to the deploy workflow.
writeLog(3);
calls = stubGithub({ deployRuns: clean });
await main();
const sent = dispatches(calls);
assert.equal(sent.length, 1, "published content must dispatch exactly one deploy");
assert.match(sent[0].href, /deploy-cloudflare\.yml\/dispatches$/);
assert.deepEqual(JSON.parse(sent[0].body), { ref: "main" }, "the deploy is dispatched on main");

// 3. A deploy already running when something published: the question is TIME, not commit and not
// status. On 2026-12-18 the old answer ("a deploy is running, do not stack") left a published film off
// /videos for hours because that deploy started before the row was written. GitHub queues a dispatch
// behind the running deploy, so dispatching is safe; skipping is what loses the publish.
const PUBLISHED_AT = "2026-12-18T06:21:59Z";
process.env.PUBLISH_COMPLETED_AT = PUBLISHED_AT;
writeLog(3);
calls = stubGithub({ deployRuns: [{ id: 9, status: "in_progress", conclusion: null, head_sha: "a".repeat(40), created_at: "2026-12-18T06:10:00Z" }, ...clean] });
{
  const { logs } = await quietConsole(() => main());
  assert.equal(dispatches(calls).length, 1, "a deploy that started before the publish cannot carry it, so a rebuild is dispatched");
  assert.ok(logs.some((line) => line.includes("action=dispatch")), "the decision is logged");
}

// 3a. A deploy that started AFTER the publish reads the database with the row in it, so no second
// build is queued - and the skip names the run and time it trusted.
writeLog(3);
calls = stubGithub({ deployRuns: [{ id: 9, status: "in_progress", conclusion: null, head_sha: "a".repeat(40), created_at: "2026-12-18T06:25:00Z" }, ...clean] });
{
  const { logs } = await quietConsole(() => main());
  assert.equal(dispatches(calls).length, 0, "a deploy created after the publish carries it, so nothing is stacked");
  assert.ok(logs.some((line) => line.includes("action=skip")), "the decision is logged");
}
delete process.env.PUBLISH_COMPLETED_AT;

// 3b. The dispatch is accepted but no run appears: that is not a deploy, and it must be loud.
writeLog(3);
calls = stubGithub({ deployRuns: clean, startsRun: false });
{
  const before = process.exitCode;
  process.exitCode = undefined;
  const { errors } = await quietConsole(() => main());
  assert.equal(dispatches(calls).length, 1, "the dispatch was still sent");
  assert.equal(process.exitCode, 1, "an accepted dispatch with no run behind it fails the run");
  assert.ok(
    errors.some((line) => line.includes("no new run appeared")),
    "and says that the published content is not live",
  );
  process.exitCode = before;
}

// 3c. The dispatch is accepted and the run appears a read later: that is a deploy, and the
// publisher must not call it a failure. This is the 2026-12-17 race, where the deploy started one
// second after the single read that used to decide the question.
writeLog(1);
calls = stubGithub({ deployRuns: clean, appearsOnRead: 2 });
{
  const before = process.exitCode;
  process.exitCode = undefined;
  const { errors, logs } = await quietConsole(() => main());
  assert.equal(dispatches(calls).length, 1, "the dispatch was sent once");
  assert.notEqual(process.exitCode, 1, "a deploy that appears on the second read is not a failure");
  assert.ok(
    logs.some((line) => line.includes("dispatched deploy-cloudflare.yml on main (https://example/4242)")),
    "and the run it found is named",
  );
  assert.ok(!errors.some((line) => line.includes("no new run appeared")), "no false alarm");
  process.exitCode = before;
}

// 4. The last deploy failed: alarm, never retry from a publisher tick.
writeLog(2);
calls = stubGithub({
  deployRuns: [{ id: 7, status: "completed", conclusion: "failure", html_url: "https://example/7" }, ...clean],
  servedSha: "a".repeat(40),
  mainTip: "b".repeat(40),
});
const previousExit = process.exitCode;
process.exitCode = undefined;
// The alarm path names the production/main divergence in both the summary and annotation. Capture
// it here instead of printing it from a test.
const alarmErrors = [];
const alarmLogs = [];
const originalError = console.error;
const originalLog = console.log;
console.error = (...args) => {
  alarmErrors.push(args.map(String).join(" "));
};
console.log = (...args) => {
  alarmLogs.push(args.map(String).join(" "));
};
await main();
console.error = originalError;
console.log = originalLog;
assert.equal(dispatches(calls).length, 0, "a failed deploy is never retried from a publisher tick");
assert.equal(process.exitCode, 1, "a failed deploy is loud");
assert.ok(
  alarmErrors.some((line) => line.startsWith("::error::production serves aaaaaaaaaaaa but main is at bbbbbbbbbbbb")),
  "the main/production mismatch must be visible in the alarm annotation",
);
assert.ok(
  alarmLogs.some((line) => line.includes("action=alarm")),
  "the decision must still be logged for the operator",
);
process.exitCode = previousExit;

// 5. A green deploy history does not hide a production/main divergence.
writeLog(0);
calls = stubGithub({ deployRuns: clean, servedSha: "c".repeat(40), mainTip: "d".repeat(40) });
{
  const before = process.exitCode;
  process.exitCode = undefined;
  const { errors, logs } = await quietConsole(() => main());
  assert.equal(dispatches(calls).length, 0, "a read-only divergence check does not dispatch a deploy");
  assert.equal(process.exitCode, 1, "a current production/main difference fails the publisher step");
  assert.ok(errors.some((line) => line.includes("production serves cccccccccccc but main is at dddddddddddd")));
  assert.ok(logs.some((line) => line.includes("production serves cccccccccccc, main is at dddddddddddd")));
  process.exitCode = before;
}

// 6. A previous publisher failure records that the same divergence was already reported.
writeLog(0);
calls = stubGithub({
  deployRuns: clean,
  servedSha: "c".repeat(40),
  mainTip: "d".repeat(40),
  publisherRuns: [{ id: 99, status: "completed", conclusion: "failure", head_sha: "d".repeat(40), created_at: "2026-12-21T11:00:00Z" }],
});
{
  const before = process.exitCode;
  process.exitCode = undefined;
  const { errors, logs } = await quietConsole(() => main());
  assert.equal(process.exitCode, undefined, "an unchanged divergence is not alarmed again after its publisher failure was recorded");
  assert.ok(logs.some((line) => line.includes("already reported by publisher run 99")));
  assert.equal(errors.length, 0);
  process.exitCode = before;
}

// 7. A failed publisher-history read is not treated as an empty history.
writeLog(0);
calls = stubGithub({ deployRuns: clean, historyStatus: 403 });
await assert.rejects(
  quietConsole(() => main()),
  /GET \/repos\/zikrmediaofficial-Main\/Zikr\/actions\/workflows\/publish-social\.yml\/runs\?per_page=10 -> 403/,
  "a denied history read fails visibly instead of clearing previousRun",
);
assert.equal(dispatches(calls).length, 0, "no rebuild dispatch follows an unread publisher history");

console.log("publish-rebuild-dispatch: both paths proven");

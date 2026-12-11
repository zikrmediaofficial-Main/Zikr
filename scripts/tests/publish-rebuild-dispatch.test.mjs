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
process.env.GH_TOKEN = "test-token";
process.env.PUBLISH_LOG = logPath;
delete process.env.DRY_RUN;
delete process.env.GITHUB_STEP_SUMMARY;

const { main } = await import("../ci/rebuild-after-publish.mjs");

function stubGithub({ deployRuns }) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const href = String(url);
    const method = init.method ?? "GET";
    calls.push({ href, method, body: init.body ?? null });
    const json = (payload) =>
      new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json" } });
    if (href.includes("/dispatches")) return new Response(null, { status: 204 });
    if (href.includes("deploy-cloudflare.yml/runs")) return json({ workflow_runs: deployRuns });
    if (href.includes("publish-site-content.yml/runs")) return json({ workflow_runs: [] });
    return json({});
  };
  return calls;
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

// 3. A deploy already running: skip, never stack.
writeLog(3);
calls = stubGithub({ deployRuns: [{ id: 9, status: "in_progress", conclusion: null }, ...clean] });
await main();
assert.equal(dispatches(calls).length, 0, "a running deploy is never stacked");

// 4. The last deploy failed: alarm, never retry from a publisher tick.
writeLog(2);
calls = stubGithub({
  deployRuns: [{ id: 7, status: "completed", conclusion: "failure", html_url: "https://example/7" }, ...clean],
});
const previousExit = process.exitCode;
process.exitCode = undefined;
await main();
assert.equal(dispatches(calls).length, 0, "a failed deploy is never retried from a publisher tick");
assert.equal(process.exitCode, 1, "a failed deploy is loud");
process.exitCode = previousExit;

console.log("publish-rebuild-dispatch: both paths proven");

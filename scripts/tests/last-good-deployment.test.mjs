// The rollback's target, and the failure that made it necessary.
//
// On 2026-12-14 deploy run 49331504881 failed its contrast net and the rollback step reported
// success while leaving the failed build live: `wrangler rollback` chose "the previous version",
// which was a version the same run had created thirteen minutes earlier when it wrote the commit
// secret. These cases hold the replacement in place - a rollback that names the recorded version,
// and that treats a no-op as a failure rather than a success.
//
// The Cloudflare API here is a stub on localhost, so every case exercises the real script.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ACCOUNT = "acct-test";
const SCRIPT = "scripts/last-good-deployment.mjs";

function deployment(id, versionId, createdOn) {
  return { id, created_on: createdOn, versions: [{ version_id: versionId, percentage: 100 }] };
}

/** A Cloudflare Workers deployments API for two scripts, with hooks to make calls misbehave. */
async function stubApi(state, hooks = {}) {
  const posts = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    const match = url.pathname.match(/\/accounts\/([^/]+)\/workers\/scripts\/([^/]+)\/deployments$/);
    if (!match) {
      response.writeHead(404, { "content-type": "application/json" });
      response.end(JSON.stringify({ success: false, errors: [{ message: "no route" }] }));
      return;
    }
    const script = match[2];
    const send = (status, payload) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(payload));
    };

    if (request.method === "GET") {
      send(200, { success: true, result: { deployments: state[script] ?? [] } });
      return;
    }

    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", () => {
      const parsed = JSON.parse(body || "{}");
      posts.push({ script, body: parsed });
      if (hooks.failPost === script) {
        send(400, { success: false, errors: [{ message: "deployment refused" }] });
        return;
      }
      if (hooks.ignorePost === script) {
        // Accepts the call and leaves the old version serving: the no-op that shipped tonight.
        send(200, { success: true, result: {} });
        return;
      }
      const versionId = parsed.versions?.[0]?.version_id;
      state[script].unshift(deployment(`dep-${posts.length}`, versionId, new Date().toISOString()));
      send(200, { success: true, result: {} });
    });
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    base: `http://127.0.0.1:${port}`,
    posts,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function run(args, base) {
  return new Promise((resolve) => {
    const child = spawn("node", [SCRIPT, ...args], {
      env: {
        ...process.env,
        CLOUDFLARE_ACCOUNT_ID: ACCOUNT,
        CLOUDFLARE_API_TOKEN: "test-token",
        CLOUDFLARE_API_BASE_URL: base,
        GITHUB_SHA: "bc9349b2",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

function freshState() {
  return {
    zikr: [
      deployment("dep-new", "version-new", "2026-12-14T16:36:10Z"),
      deployment("dep-old", "version-old", "2026-12-14T14:17:47Z"),
    ],
    "zikr-admin": [
      deployment("dep-admin-new", "version-admin-new", "2026-12-14T16:36:13Z"),
      deployment("dep-admin-old", "version-admin-old", "2026-12-14T14:18:02Z"),
    ],
  };
}

const workdir = mkdtempSync(join(tmpdir(), "last-good-"));

/** Case 1: record reads what both Workers are serving and writes it down. */
{
  const state = freshState();
  const api = await stubApi(state);
  const out = join(workdir, "record.json");
  const result = await run(["record", "--out", out], api.base);
  await api.close();
  assert.equal(result.code, 0, result.stderr);
  const written = JSON.parse(readFileSync(out, "utf8"));
  assert.equal(written.commit, "bc9349b2");
  assert.equal(written.workers.zikr.versionId, "version-new");
  assert.equal(written.workers["zikr-admin"].versionId, "version-admin-new");
  assert.equal(written.workers.zikr.deploymentId, "dep-new");
}

/** Case 2: rollback deploys the recorded version ids, public Worker first. */
{
  const state = freshState();
  const api = await stubApi(state);
  const record = join(workdir, "record-two.json");
  writeFileSync(
    record,
    JSON.stringify({
      commit: "aaa552b3",
      recordedAt: "2026-12-14T14:20:00Z",
      workers: {
        zikr: { deploymentId: "dep-old", versionId: "version-old" },
        "zikr-admin": { deploymentId: "dep-admin-old", versionId: "version-admin-old" },
      },
    }),
  );
  const result = await run(["rollback", "--record", record, "--message", "auto-rollback: test"], api.base);
  await api.close();
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(
    api.posts.map((post) => post.script),
    ["zikr", "zikr-admin"],
    "the public Worker rolls back first, then the admin Worker",
  );
  assert.equal(api.posts[0].body.versions[0].version_id, "version-old");
  assert.equal(api.posts[0].body.versions[0].percentage, 100);
  assert.equal(api.posts[0].body.strategy, "percentage");
  assert.equal(api.posts[0].body.annotations["workers/message"], "auto-rollback: test");
  assert.equal(state.zikr[0].versions[0].version_id, "version-old");
}

/** Case 3: the 2026-12-14 shape - the record names the version already serving. */
{
  const state = freshState();
  const api = await stubApi(state);
  const record = join(workdir, "record-same.json");
  writeFileSync(
    record,
    JSON.stringify({
      commit: "bc9349b2",
      workers: {
        zikr: { versionId: "version-new" },
        "zikr-admin": { versionId: "version-admin-new" },
      },
    }),
  );
  const result = await run(["rollback", "--record", record], api.base);
  await api.close();
  assert.equal(result.code, 0, result.stderr);
  assert.equal(
    api.posts[0].body.versions[0].version_id,
    "version-old",
    "a record naming the live version must fall through to a version that is not serving",
  );
}

/** Case 4: a rollback with nothing older to go back to is an error, not a green step. */
{
  const state = {
    zikr: [deployment("dep-only", "version-only", "2026-12-14T16:36:10Z")],
    "zikr-admin": [deployment("dep-admin-only", "version-admin-only", "2026-12-14T16:36:13Z")],
  };
  const api = await stubApi(state);
  const record = join(workdir, "record-only.json");
  writeFileSync(
    record,
    JSON.stringify({ workers: { zikr: { versionId: "version-only" }, "zikr-admin": { versionId: "version-admin-only" } } }),
  );
  const result = await run(["rollback", "--record", record], api.base);
  await api.close();
  assert.notEqual(result.code, 0, "a no-op rollback must fail the step");
  assert.match(result.stderr, /::error::zikr is already serving version-only/);
  assert.equal(api.posts.length, 0, "nothing was deployed");
}

/** Case 5: the API accepts the call and the old version keeps serving. */
{
  const state = freshState();
  const api = await stubApi(state, { ignorePost: "zikr" });
  const record = join(workdir, "record-ignored.json");
  writeFileSync(record, JSON.stringify({ workers: { zikr: { versionId: "version-old" } } }));
  const result = await run(["rollback", "--record", record], api.base);
  await api.close();
  assert.notEqual(result.code, 0);
  assert.match(result.stderr, /::error::zikr still serves version-new after the rollback asked for version-old/);
}

/** Case 6: the admin Worker refuses, and the step says the pair is split. */
{
  const state = freshState();
  const api = await stubApi(state, { failPost: "zikr-admin" });
  const record = join(workdir, "record-admin.json");
  writeFileSync(
    record,
    JSON.stringify({
      workers: {
        zikr: { versionId: "version-old" },
        "zikr-admin": { versionId: "version-admin-old" },
      },
    }),
  );
  const result = await run(["rollback", "--record", record], api.base);
  await api.close();
  assert.notEqual(result.code, 0);
  assert.match(result.stderr, /::error::zikr-admin: .*deployment refused/);
  assert.match(
    result.stderr,
    /The public Worker may have rolled back while the admin Worker did not/,
    "a half rollback has to name the consequence, not just the failure",
  );
}

/** Case 7: no record at all still rolls back, to a version that is not serving. */
{
  const state = freshState();
  const api = await stubApi(state);
  const result = await run(["rollback", "--record", join(workdir, "absent.json")], api.base);
  await api.close();
  assert.equal(result.code, 0, result.stderr);
  assert.equal(api.posts[0].body.versions[0].version_id, "version-old");
  assert.match(result.stdout, /::warning::No last-good-deployment record/);
}

/** Case 8: a record that predates the run is refused, because it would enshrine a split. */
{
  const state = freshState();
  const api = await stubApi(state);
  const ok = join(workdir, "record-after-ok.json");
  const before = await run(["record", "--out", ok, "--after", "2026-12-14T16:00:00Z"], api.base);
  assert.equal(before.code, 0, before.stderr);
  const late = join(workdir, "record-after-late.json");
  const after = await run(["record", "--out", late, "--after", "2026-12-14T17:00:00Z"], api.base);
  await api.close();
  assert.notEqual(after.code, 0, "a deployment older than the run must not be recorded as last good");
  assert.match(after.stderr, /::error::zikr is serving a deployment created 2026-12-14T16:36:10Z, before this run started/);
}

console.log("last-good-deployment: recorded target, explicit version deploy, and a no-op rollback fails");

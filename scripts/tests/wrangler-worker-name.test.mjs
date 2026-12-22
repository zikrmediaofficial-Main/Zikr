/**
 * The wrangler configs are JSONC, and the deploy workflow read one of them with plain jq.
 *
 * On 2026-12-22 the "Provision the cache purge secret" step ran `jq -r '.name' wrangler.jsonc`,
 * jq answered `parse error: Invalid numeric literal at line 7, column 5` (line 7 is the first `//`
 * comment block), `set -e` turned that into exit code 5, and the step died before it sent anything.
 * Its own error messages never printed. Everything after it was skipped: the admin Worker deploy,
 * the admin data probe, the smoke - so the public Worker shipped and the admin Worker did not, and
 * the run was red for a reason that named none of that.
 *
 * The assertions here read the real files, and the last one reads the workflow the way the runner
 * would run it, so a future edit that goes back to jq fails here rather than on main at half past.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { workerNameFrom, stripJsonComments } from "../wrangler-worker-name.mjs";

// 1. The real configs are not JSON. This is the defect, asserted rather than described: if either
//    file ever becomes strict JSON the parse below stops throwing and this test says so.
for (const path of ["wrangler.jsonc", "wrangler.admin.jsonc"]) {
  const source = readFileSync(path, "utf8");
  assert.throws(() => JSON.parse(source), `${path} must still be JSONC for this test to mean anything`);
}

// 2. The name comes out of the file the deploy actually ships.
const root = readFileSync("wrangler.jsonc", "utf8");
assert.equal(workerNameFrom(root), "zikr", "wrangler.jsonc deploys the zikr worker");
assert.equal(workerNameFrom(readFileSync("wrangler.admin.jsonc", "utf8")), "zikr-admin", "wrangler.admin.jsonc deploys zikr-admin");

// 3. A `//` inside a value is not a comment. Deleting it is how a Worker name becomes one that does
//    not exist, which is the failure the step's own comment warns about.
assert.equal(workerNameFrom('{ "name": "zikr", "url": "https://example.test/x" }'), "zikr");
assert.equal(
  workerNameFrom('{\n  "name": "zikr", // the worker\n  "route": "https://a.test//b"\n}'),
  "zikr",
  "a comment and a double slash inside a string are different things",
);

// 4. Block comments, which the configs also carry.
assert.equal(workerNameFrom('{\n  /* why */\n  "name": "zikr"\n}'), "zikr");

// 5. A config with no name fails saying that, rather than printing the word "null" into a URL.
assert.throws(() => workerNameFrom('{ "main": "worker.ts" }'), /names no worker/);
assert.throws(() => workerNameFrom('{ "name": "  " }'), /names no worker/);

// 6. The workflow reads the name through this script and not through jq.
const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");
assert.doesNotMatch(
  workflow,
  /jq\s+(-[a-z]+\s+)*'\.name'\s+wrangler\.jsonc/,
  "the workflow must not parse a JSONC config with jq: that is exit code 5 before the step does anything",
);
assert.match(
  workflow,
  /worker_name="\$\(node scripts\/wrangler-worker-name\.mjs wrangler\.jsonc\)"/,
  "the worker name comes from scripts/wrangler-worker-name.mjs",
);

console.log("wrangler-worker-name: ok (JSONC read the way the runner reads it, and the workflow uses it)");

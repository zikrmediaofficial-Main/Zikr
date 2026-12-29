import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments, stripCommentsForFile } from "../lib/source-code.mjs";

/**
 * The stall guard must install the queue backend before its first queue read.
 *
 * On 2026-12-22 the guard failed its own run every hour with "could not read the publish queue
 * (Supabase REST 402: ... exceed_egress_quota)" and filed no stall while slots came due. Nothing was
 * wrong with its logic: `supabaseServerAdminRequest` routes on QUEUE_BACKEND, the Postgres branch
 * needs a driver registered by whoever runs it, the publisher registers one in its entry point, and
 * the guard runs its script directly with neither QUEUE_BACKEND nor SUPABASE_DB_URL in its step env.
 * So it took the Supabase path every hour, by construction.
 *
 * The fix is one line in the guard and two in its workflow. This test is what stops the line being
 * deleted later as redundant, or a future runner being written without it.
 */

// Stripped, so a paragraph about installQueueBackend cannot satisfy a check that the call is there.
const guard = stripComments(readFileSync("scripts/jobs/publish-stall-guard.ts", "utf8"));
const workflow = stripCommentsForFile(".github/workflows/publish-stall-guard.yml", readFileSync(".github/workflows/publish-stall-guard.yml", "utf8"));
const runner = stripComments(readFileSync("scripts/run-background-jobs.ts", "utf8"));

// Scoped to main(): the test file imports evaluateStall and friends, and an install call at module
// scope would register a driver in the test process. The order that matters is inside main().
const mainAt = guard.indexOf("async function main() {");
assert.notEqual(mainAt, -1, "the guard must still have a main(), which is where the backend is installed");

const installAt = guard.indexOf("await installQueueBackend(", mainAt);
assert.notEqual(
  installAt,
  -1,
  "publish-stall-guard main() must call await installQueueBackend() - without it the guard reads the queue over the REST gateway, which answers 402, and it is blind while reporting a verdict",
);

// The call, not the name: main()'s own comment says the word, and a check that matched prose would
// pass on a guard whose only mention of the function was in a paragraph.
const firstRead = /supabaseServerAdminRequest\s*[<(]/.exec(guard.slice(mainAt));
assert.notEqual(firstRead, null, "the guard must still read the queue through supabaseServerAdminRequest, which is what routes on QUEUE_BACKEND");
const firstReadAt = mainAt + firstRead.index;
// The cache-purge read is the first thing main() asks the queue for, through a dependency rather
// than by name, so it is the read an install placed a few lines lower would still miss.
const cacheReadAt = guard.indexOf("reportCachePurgeFailure(now", mainAt);
assert.notEqual(cacheReadAt, -1, "the guard must still report the stored cache-purge failure, which is the first read main() makes");
assert.ok(
  installAt < cacheReadAt,
  "the guard must install the queue backend before the cache-purge read as well as before the queue read: both leave through the same gateway",
);

assert.ok(
  installAt < firstReadAt,
  "the guard must install the queue backend BEFORE its first supabaseServerAdminRequest call, not after it: an install after the read leaves the read on the REST path",
);

// One install, not a copy per runner. A second copy is how the guard came to be missing it.
const installs = runner.match(/installQueueBackend\(/g) ?? [];
assert.equal(installs.length, 1, "scripts/run-background-jobs.ts must call the shared installQueueBackend once, not carry its own copy");
assert.ok(
  runner.includes('from "./lib/install-queue-backend"'),
  "scripts/run-background-jobs.ts must import installQueueBackend from the shared module, so there is one place the line lives",
);
assert.ok(
  guard.includes('from "../lib/install-queue-backend"'),
  "the guard must import the shared installQueueBackend, not re-implement the driver registration",
);

// The workflow owes the flag and the connection string, or the install does nothing: queueStoreMode()
// reads QUEUE_BACKEND and returns supabase without it, and the Postgres driver needs SUPABASE_DB_URL.
const guardStepAt = workflow.indexOf("- name: Check the publish queue for a stall");
assert.notEqual(guardStepAt, -1, "the guard workflow must still have its check step");
const stepEnv = workflow.slice(guardStepAt, workflow.indexOf("run: |", guardStepAt));
assert.ok(
  /QUEUE_BACKEND:\s*postgres/.test(stepEnv),
  "the guard step must set QUEUE_BACKEND: postgres, or the install is a no-op and the read goes back to the REST path",
);
assert.ok(
  /SUPABASE_DB_URL:\s*\$\{\{\s*secrets\.SUPABASE_DB_URL\s*\}\}/.test(stepEnv),
  "the guard step must pass SUPABASE_DB_URL, or the Postgres driver has no connection",
);

// A preflight that fails with the database's own error, before the guard runs. A guard that quietly
// falls back to a path answering 402 is worse than no guard: its output still looks like a verdict.
const preflightAt = workflow.indexOf("- name: Verify database access");
assert.notEqual(preflightAt, -1, "the guard workflow must prove the database connection before the guard runs");
assert.ok(preflightAt < guardStepAt, "the database preflight must come before the guard step, not after it");
const preflight = workflow.slice(preflightAt, guardStepAt);
assert.ok(preflight.includes("psql"), "the preflight must prove the path the guard uses, which is psql over SUPABASE_DB_URL");
assert.ok(
  preflight.includes("social_publish_queue"),
  "the preflight must count a table the guard reads, so a reachable database with the wrong one still fails",
);
assert.ok(
  preflight.includes("exit 1"),
  "the preflight must fail the run when the database does not answer, rather than letting the guard fall back",
);

console.log("Publish stall guard queue backend contract passed: the backend is installed before the first read, the workflow sets the flag and the URL, and a psql preflight fails loudly.");

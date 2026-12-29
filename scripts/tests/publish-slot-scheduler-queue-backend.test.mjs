import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments, stripCommentsForFile } from "../lib/source-code.mjs";

/**
 * The publish slot scheduler must reach the queue the way the publisher does, not through REST.
 *
 * On 2026-12-22 the tick failed every ten minutes at its first read with "Supabase REST 402: ...
 * exceed_egress_quota", so no slot was ever prepared and the queue was fed only by the daily worker.
 * Nothing was wrong with its arithmetic: it carried its own `rest()` helper that fetched
 * ${SUPABASE_URL}/rest/v1 directly, so it never passed through the layer that routes on QUEUE_BACKEND
 * and the database path could not be selected for it at all.
 *
 * The fix is that helper, the install line, and two lines of workflow env. This test is what stops
 * any of the three being dropped later as redundant - a scheduler that quietly returns to the REST
 * path still prints a decision, and a decision read from a 402 is not a decision.
 */

// Stripped, so a paragraph explaining the fix cannot satisfy a check that the code is there.
const scheduler = stripComments(readFileSync("scripts/jobs/publish-slot-scheduler.ts", "utf8"));
const workflow = stripCommentsForFile(".github/workflows/video-publish-scheduler.yml", readFileSync(".github/workflows/video-publish-scheduler.yml", "utf8"));
const schema = stripComments(readFileSync("src/lib/queue-gateway/schema.ts", "utf8"));
const client = stripComments(readFileSync("src/lib/queue-pg/client.ts", "utf8"));

// Scoped to main(): the decision functions are imported at module scope, and an install there would
// register a driver in any process that imports the file. The order that matters is inside main().
const mainAt = scheduler.indexOf("async function main() {");
assert.notEqual(mainAt, -1, "the scheduler must still have a main(), which is where the backend is installed");

const installAt = scheduler.indexOf("await installQueueBackend(", mainAt);
assert.notEqual(
  installAt,
  -1,
  "publish-slot-scheduler main() must call await installQueueBackend() - without it the Postgres branch of the queue client has no driver and every read fails, or worse, the call falls back to the REST gateway that answers 402",
);

// The call, not the name: the header comment says the word, and a check that matched prose would
// pass on a scheduler whose only mention of the client was in a paragraph.
const firstRead = /await rest[<(]/.exec(scheduler.slice(mainAt));
assert.notEqual(
  firstRead,
  null,
  "the scheduler must read the queue through its rest() helper, which is where the routing lives",
);
assert.ok(
  installAt < mainAt + firstRead.index,
  "the scheduler must install the queue backend BEFORE its first queue read, not after it: an install after the read leaves that read on the REST path",
);

// And the helper has to be the routing one. A helper that builds its own request is the defect this
// test exists for, and it would pass every check above.
const helperAt = scheduler.indexOf("async function rest<T>(");
assert.notEqual(helperAt, -1, "the scheduler must keep one rest() helper, so there is one place the routing lives");
const helper = scheduler.slice(helperAt, mainAt);
assert.ok(
  /return supabaseServerAdminRequest<T>\(/.test(helper),
  "rest() must delegate to supabaseServerAdminRequest, which is what routes on QUEUE_BACKEND; a helper that fetches on its own bypasses the routing entirely",
);

// The defect itself: no call site may talk to the REST gateway on its own. A helper that fetches
// ${SUPABASE_URL}/rest/v1 bypasses the routing layer entirely, whatever the workflow sets.
assert.ok(
  !/fetch\(\s*`\$\{SUPABASE_URL\}/.test(scheduler),
  "the scheduler must not fetch SUPABASE_URL itself: that path skips the QUEUE_BACKEND routing and is the one that answers 402",
);
assert.ok(
  scheduler.includes('from "../lib/install-queue-backend"'),
  "the scheduler must import the shared installQueueBackend, not re-implement the driver registration",
);

// The workflow owes the flag and the connection string, or the install does nothing: queueStoreMode()
// returns supabase without the flag, and the Postgres driver needs SUPABASE_DB_URL.
const decideStepAt = workflow.indexOf("- name: Decide and dispatch");
assert.notEqual(decideStepAt, -1, "the scheduler workflow must still have its decide step");
const stepEnv = workflow.slice(decideStepAt, workflow.indexOf("run:", decideStepAt));
assert.ok(
  /QUEUE_BACKEND:\s*postgres/.test(stepEnv),
  "the decide step must set QUEUE_BACKEND: postgres, or the install is a no-op and every read goes back to the REST path",
);
assert.ok(
  /SUPABASE_DB_URL:\s*\$\{\{\s*secrets\.SUPABASE_DB_URL\s*\}\}/.test(stepEnv),
  "the decide step must pass SUPABASE_DB_URL, or the Postgres driver has no connection",
);

// A preflight that fails with the database's own error, before the scheduler runs.
const preflightAt = workflow.indexOf("- name: Verify database access");
assert.notEqual(preflightAt, -1, "the workflow must prove the database connection before the scheduler runs");
assert.ok(preflightAt < decideStepAt, "the database preflight must come before the decide step, not after it");
const preflight = workflow.slice(preflightAt, decideStepAt);
assert.ok(preflight.includes("psql"), "the preflight must prove the path the scheduler uses, which is psql over SUPABASE_DB_URL");
assert.ok(
  preflight.includes("video_publish_slots"),
  "the preflight must count a table the scheduler reads, so a reachable database with the wrong one still fails",
);
assert.ok(preflight.includes("exit 1"), "the preflight must fail the run when the database does not answer, rather than letting the scheduler fall back");

// The start-up guard has to be satisfied by the path the run actually uses. It used to demand
// SUPABASE_URL and a service key unconditionally while the workflow passed SUPABASE_URL from a
// secret that does not exist in this repository, so every tick exited here - one line before its
// first query - and the run said "SUPABASE_URL and a service key are required", not 402. A guard
// that refuses the database path for want of a REST credential keeps the tick red however healthy
// the database is.
assert.ok(
  /queueStoreMode\(\) !== "postgres" && \(!SUPABASE_URL \|\| !SERVICE_KEY\)/.test(scheduler),
  "the scheduler's start-up guard must be satisfied by QUEUE_BACKEND=postgres: demanding SUPABASE_URL and a service key unconditionally is what made every tick exit before its first query",
);

// And the workflow must not hand it an empty URL through a secret that may not exist.
assert.ok(
  /SUPABASE_URL:\s*https:\/\/ntflviervzcsrxndbpuk\.supabase\.co/.test(stepEnv),
  "the decide step must set SUPABASE_URL to the project's literal URL, as the publisher does; secrets.SUPABASE_URL is not set in this repository and arrives empty",
);

// The driver is a real dependency now, so the job has to install it. npx tsx would resolve the
// scheduler's imports but not `pg`, which is the one import the database path cannot do without.
assert.ok(
  workflow.includes("pnpm install --frozen-lockfile"),
  "the workflow must install dependencies: the Postgres driver is a package, and npx tsx alone cannot load it",
);
assert.ok(
  /run:\s*pnpm exec tsx scripts\/jobs\/publish-slot-scheduler\.ts/.test(workflow),
  "the decide step must run the scheduler through the installed toolchain (pnpm exec tsx), not npx",
);

// Every table the tick touches has to be in the queue boundary. A table outside it leaves for
// /rest/v1 and dies at the gateway with 402, which is the whole failure this change removes - so a
// new read added later is caught here rather than in production at the next tick.
for (const table of [
  "admin_settings",
  "video_publish_slots",
  "video_generation_requests",
  "video_publish_slot_dispatches",
  "studio_publish_slots",
  "studio_type_settings",
]) {
  assert.ok(
    new RegExp(`\\n\\s*${table}:\\s*\\{`).test(schema),
    `${table} is read by the slot scheduler and must be in the queue boundary (src/lib/queue-gateway/schema.ts), or the read leaves for the REST gateway and answers 402`,
  );
}

// The dispatch key is slot id plus slot date, and it is compared as a string against the date the
// plan computed ('YYYY-MM-DD'). A `date` column parsed into a Date would serialise to
// '2026-12-23T00:00:00.000Z', never match, and the tick would dispatch the same slot again.
assert.ok(
  /setTypeParser\(\s*1082/.test(client),
  "the Postgres driver must keep date columns as 'YYYY-MM-DD' (type 1082): the scheduler's dispatch key is built from that string, and a Date would silently never match",
);

// ignore-duplicates is what makes a second write inside the same window a no-op instead of a unique
// violation. It is not upsert and the translator must not treat it as one.
const translator = stripComments(readFileSync("src/lib/queue-gateway/postgrest.ts", "utf8"));
assert.ok(
  translator.includes("ON CONFLICT DO NOTHING"),
  "the translator must support Prefer: resolution=ignore-duplicates as ON CONFLICT DO NOTHING, which is the header the scheduler writes its dispatch row with",
);

console.log(
  "Publish slot scheduler queue backend contract passed: the backend is installed before the first read, no call site fetches the REST gateway, the workflow sets the flag and the URL and proves the connection, and every table the tick touches is in the boundary.",
);

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// GitHub dropped 118 of 144 scheduled publish ticks and 67 of 96 health checks in a measured day,
// while the queue was loaded. The cadence moved to the Worker's cron trigger, and the GitHub
// schedules stayed as an hourly fallback. This test pins the shape so neither half can drift.

const wrangler = readFileSync("wrangler.jsonc", "utf8");
const worker = readFileSync("worker.ts", "utf8");
const publisher = readFileSync(".github/workflows/video-publish-scheduler.yml", "utf8");
const health = readFileSync(".github/workflows/site-health.yml", "utf8");

// The Worker owns the two cadences, and they are the ones the workflows expect.
assert.match(wrangler, /"triggers"\s*:\s*\{[\s\S]*?"crons"\s*:\s*\[[^\]]*"\*\/10 \* \* \* \*"/, "the publish tick must be a Worker cron");
assert.match(wrangler, /"crons"\s*:\s*\[[^\]]*"3,18,33,48 \* \* \* \*"/, "the health check must be a Worker cron");

assert.match(worker, /"\*\/10 \* \* \* \*":\s*"video-publish-scheduler\.yml"/, "the ten-minute cron starts the publisher");
assert.match(worker, /"3,18,33,48 \* \* \* \*":\s*"site-health\.yml"/, "the quarter-hour cron starts the health check");

// Dispatch happens before the OpenNext scheduled handler runs, and a failure never throws the
// cron away: the fallback is the whole reason this is safe.
const scheduledAt = worker.indexOf("async scheduled(");
const dispatchAt = worker.indexOf("await dispatchCronWorkflow(controller.cron, env);");
const delegateAt = worker.indexOf("const handler = (openNextWorker as { scheduled?");
assert.ok(scheduledAt > 0 && dispatchAt > scheduledAt, "the cron dispatch must live in the scheduled handler");
assert.ok(delegateAt > dispatchAt, "the dispatch must not replace the OpenNext scheduled work");
assert.match(worker, /no dispatch token on this Worker/, "a missing token must be said out loud, not swallowed");

// A dispatch carries no inputs: both workflows gate themselves, and an invented input would be a
// second switch beside the one that exists.
assert.match(worker, /body:\s*JSON\.stringify\(\{\s*ref:\s*"main"\s*\}\)/, "a cron dispatch carries no inputs");

// The GitHub side is an hourly fallback, not the cadence.
assert.match(publisher, /- cron: "7 \* \* \* \*"/, "the publisher's GitHub schedule is the hourly fallback");
assert.doesNotMatch(publisher, /- cron: "\*\/10/, "the ten-minute cadence belongs to the Worker now");
assert.match(health, /- cron: "23 \* \* \* \*"/, "the health check's GitHub schedule is the hourly fallback");
assert.doesNotMatch(health, /- cron: "3,18,33,48/, "the quarter-hour cadence belongs to the Worker now");

// Neither workflow may lose the manual door the dispatch uses.
assert.match(publisher, /workflow_dispatch:/, "the publisher must stay dispatchable");
assert.match(health, /workflow_dispatch:/, "the health check must stay dispatchable");

console.log("worker-cron-dispatch: ok (Worker owns the cadence, GitHub keeps an hourly fallback)");

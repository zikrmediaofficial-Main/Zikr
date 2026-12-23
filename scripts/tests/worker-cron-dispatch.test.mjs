import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// GitHub dropped 118 of 144 scheduled publish-scheduler fires and 67 of 96 health checks in a
// measured day, while the workflows this repository's own Cloudflare cron already dispatches ran at
// or above their intended count. So the two cadences move to the trigger that does not go missing,
// and the GitHub schedules stay as hourly fallbacks. This pins both halves.

const trigger = readFileSync("workers/cron-trigger/index.mjs", "utf8");
const worker = readFileSync("worker.ts", "utf8");
const wrangler = readFileSync("wrangler.jsonc", "utf8");
const triggerWrangler = readFileSync("workers/cron-trigger/wrangler.jsonc", "utf8");
const publisher = readFileSync(".github/workflows/video-publish-scheduler.yml", "utf8");
const health = readFileSync(".github/workflows/site-health.yml", "utf8");

// The trigger runs every five minutes, so both new cadences have to be multiples of that.
assert.match(triggerWrangler, /"crons":\s*\["\*\/5 \* \* \* \*"\]/, "the trigger's own cron is the five-minute boundary");
assert.match(
  trigger,
  /\{ workflow: "video-publish-scheduler\.yml", everyMinutes: 10, inputs: \{ dispatch_origin: "cron-worker" \} \}/,
  "the publish scheduler fires every ten minutes from the trigger, and every dispatch carries the marker that makes it traceable to the Worker",
);
assert.match(
  trigger,
  /\{ workflow: "site-health\.yml", everyMinutes: 15, inputs: \{ dispatch_origin: "cron-worker" \} \}/,
  "the health check fires every fifteen minutes from the trigger, with the marker on every dispatch",
);

// It dispatches with the token it already holds, and a failure is loud rather than silent.
assert.match(trigger, /Authorization: `Bearer \$\{env\.GH_TOKEN\}`/, "the trigger dispatches with its own token");
assert.match(trigger, /throw new Error\(`\$\{workflow\}: HTTP \$\{response\.status\}/, "a refused dispatch must throw");

// The public worker does NOT grow a cron: one scheduler, in one place.
assert.doesNotMatch(wrangler, /"triggers"\s*:/, "the public worker must not gain its own cron trigger");
assert.doesNotMatch(worker, /dispatchCronWorkflow/, "the public worker must not dispatch workflows");

// The GitHub side is an hourly fallback, not the cadence.
assert.match(publisher, /- cron: "7 \* \* \* \*"/, "the publisher's GitHub schedule is the hourly fallback");
assert.doesNotMatch(publisher, /- cron: "\*\/10/, "the ten-minute cadence belongs to the trigger now");
assert.match(health, /- cron: "23 \* \* \* \*"/, "the health check's GitHub schedule is the hourly fallback");
assert.doesNotMatch(health, /- cron: "3,18,33,48/, "the quarter-hour cadence belongs to the trigger now");

// Neither workflow may lose the manual door the dispatch uses, and the publisher stays inert.
assert.match(publisher, /workflow_dispatch:/, "the publisher must stay dispatchable");
assert.match(health, /workflow_dispatch:/, "the health check must stay dispatchable");
assert.match(publisher, /VIDEO_PUBLISH_SCHEDULER_ENABLED: \$\{\{ vars\.VIDEO_PUBLISH_SCHEDULER_ENABLED \}\}/, "the publishing switch is read from the repository variables");
assert.match(publisher, /if \[\[ "\$\{VIDEO_PUBLISH_SCHEDULER_ENABLED:-\}" != "true" \]\]/, "the publishing switch stays the gate");

console.log("worker-cron-dispatch: ok (the trigger owns both cadences, GitHub keeps an hourly fallback)");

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
// The cadence is a rule, not a number of the day: a multiple of the trigger's own five-minute
// boundary, never every boundary, and the marker that makes a dispatch traceable to the Worker.
// Pinned literally, the number is what a change has to argue with, which is how the site publish
// cadence and the health check were stuck at the values they were first written with.
const cadenceOf = (workflow) => {
  const match = trigger.match(new RegExp('\\{ workflow: "' + workflow.replace(/\./g, "\\.") + '", everyMinutes: (\\d+), inputs: \\{ dispatch_origin: "cron-worker" \\} \\}'));
  assert.ok(match, workflow + " must be dispatched by the trigger, carrying the marker on every dispatch");
  return Number(match[1]);
};
for (const workflow of ["video-publish-scheduler.yml", "site-health.yml", "publish-site-content.yml"]) {
  const cadence = cadenceOf(workflow);
  assert.ok(cadence % 5 === 0 && cadence > 5, workflow + " cadence must be a multiple of the five-minute boundary and never every boundary");
}
assert.ok(cadenceOf("video-publish-scheduler.yml") <= 10, "the publish scheduler decides when a film lands, so it must stay at ten minutes or faster");
assert.ok(cadenceOf("site-health.yml") >= 15, "the health check must not be started every five minutes");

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
// What actually decides is SCHEDULER_MODE, and it has to be named here: the script defaults to SHADOW, so
// a workflow without this line prepares nothing.
assert.match(publisher, /SCHEDULER_MODE: "live"/, "the workflow is what puts the scheduler in live mode");
assert.match(publisher, /if \[\[ "\$\{SCHEDULER_MODE:-SHADOW\}" != "live" \]\]/, "SCHEDULER_MODE is the gate the preflight reports on");
// The legacy switch is reported, not obeyed. Until 2026-12-27 the preflight claimed "no slots were checked
// or dispatched" while the job carried on to check and dispatch - a step's exit ends the step, not the job -
// so an unset variable read as a shadowed scheduler. The switch is still read so an explicit "false" is
// visible on the run page; it gates nothing and must not be described as if it did.
assert.match(publisher, /if \[\[ "\$\{VIDEO_PUBLISH_SCHEDULER_ENABLED:-\}" == "false" \]\]/, "an explicit false is still reported");
assert.doesNotMatch(publisher, /no slots were checked or dispatched/, "the preflight must not claim work it goes on to do");

console.log("worker-cron-dispatch: ok (the trigger owns both cadences, GitHub keeps an hourly fallback)");

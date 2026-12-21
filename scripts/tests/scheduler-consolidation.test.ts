/**
 * One scheduler owns every recurring start.
 *
 * Four workflows used to carry their own crons on the same rows: the social publisher every five
 * minutes, the site content publisher every fifteen, the stall guard hourly, and the watchdog every
 * five to pick up whatever GitHub dropped. Every tick costs a workflow run and a set of site
 * requests, and the independent timers were competing for the same queue rows.
 *
 * This contract keeps the consolidation from drifting back: the publishers may not grow a schedule
 * of their own again, and every workflow whose schedule was removed must be a watchdog target, or
 * it would silently stop running altogether.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

const read = (path: string) => stripComments(readFileSync(path, "utf8"));

/** Workflows whose schedule was removed and whose starts now come from the watchdog. */
const WATCHDOG_OWNED = ["publish-social.yml", "publish-site-content.yml", "publish-stall-guard.yml"];

const watchdog = read("scripts/check-workflow-heartbeats.mjs");
for (const workflow of WATCHDOG_OWNED) {
  assert.ok(
    watchdog.includes(workflow),
    workflow + " has no schedule of its own, so the watchdog must own its heartbeat",
  );
  const source = read(".github/workflows/" + workflow);
  const onBlock = source.slice(source.indexOf("\non:"), source.indexOf("\npermissions:"));
  assert.ok(
    !/^\s{2}schedule:/m.test(onBlock),
    workflow + " must not carry a cron again: the watchdog is the only scheduler",
  );
  assert.ok(
    /^\s{2}workflow_dispatch:/m.test(onBlock),
    workflow + " must stay dispatchable, because that is how the watchdog starts it",
  );
}

// Exactly one recurring scheduler among these, and it is the watchdog.
const scheduler = read(".github/workflows/scheduler-watchdog.yml");
const schedulerOn = scheduler.slice(scheduler.indexOf("\non:"), scheduler.indexOf("\npermissions:"));
assert.ok(/^\s{2}schedule:/m.test(schedulerOn), "the watchdog keeps the one schedule");
const crons = [...schedulerOn.matchAll(/cron:\s*"([^"]+)"/g)].map((match) => match[1]);
assert.equal(crons.length, 1, "one dispatcher, one schedule: the watchdog carries exactly one cron");

// The social publisher keeps its event trigger, which is the redundancy the crons used to provide.
const social = read(".github/workflows/publish-social.yml");
assert.ok(social.includes("workflow_run:"), "the social publisher keeps the event trigger as its second start path");

console.log("scheduler-consolidation: one schedule, owned by the watchdog, and every removed cron is still started by it");

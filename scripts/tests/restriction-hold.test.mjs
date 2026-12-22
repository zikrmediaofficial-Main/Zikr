#!/usr/bin/env node
/**
 * One hold, three steps, one date.
 *
 * On 22 December three deploy steps died on the same Supabase 402 and were found hours apart,
 * because each was fixed where it was found. The last one to be fixed was the step that ran FIRST -
 * the admin sweep's session mint - so the hold on the sweep could never take effect: the sweep was
 * never reached.
 *
 * These cases pin the decision and the thing that would have prevented that: every restricted step
 * carries the same date, and all of them decide through this module rather than each writing its
 * own sentence.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decide, holdState, isRestriction } from "../ci/restriction-hold.mjs";

const TODAY = "2026-12-22";
const HOLD = "2027-01-06";

// 1. The hold, four ways, plus the two ways it holds nothing.
assert.equal(holdState({ today: TODAY, holdUntil: HOLD }), "held");
assert.equal(holdState({ today: HOLD, holdUntil: HOLD }), "held", "the last day of the hold is inclusive");
assert.equal(holdState({ today: "2027-01-07", holdUntil: HOLD }), "expired");
// A hold written for last January is in the past and must hold nothing, not hold forever.
assert.equal(holdState({ today: TODAY, holdUntil: "2026-01-06" }), "expired");
assert.equal(holdState({ today: TODAY, holdUntil: "" }), "unset");
assert.equal(holdState({ today: TODAY, holdUntil: "6 January 2027" }), "unset");

// 2. What a step does with each.
const required = decide({ label: "ADMIN SURFACE UNMEASURED", reason: "the password grant answered 402.", required: true, today: TODAY, holdUntil: HOLD });
assert.equal(required.exitCode, 0);
assert.equal(required.annotation, "::warning::");
assert.match(required.message, /HELD UNTIL 2027-01-06/);
assert.match(required.message, /NOT a pass/);
assert.match(required.message, /password grant answered 402/, "the message must carry the reason the step gave");

const afterHold = decide({ label: "ADMIN SURFACE UNMEASURED", reason: "the password grant answered 402.", required: true, today: "2027-01-07", holdUntil: HOLD });
assert.equal(afterHold.exitCode, 1, "on 7 January the same step fails the deploy again");
assert.equal(afterHold.annotation, "::error::");

const pastDate = decide({ label: "ADMIN SURFACE UNMEASURED", reason: "x", required: true, today: TODAY, holdUntil: "2026-01-06" });
assert.equal(pastDate.exitCode, 1, "a hold written for last January must not excuse today's failure");
assert.match(pastDate.message, /holds nothing/);

// A surface nobody requires still says it was not measured, and still says it is held; what it
// does not do is fail the deploy.
const notRequired = decide({ label: "ADMIN SURFACE UNMEASURED", reason: "no account.", required: false, today: TODAY, holdUntil: HOLD });
assert.equal(notRequired.exitCode, 0);
assert.equal(notRequired.annotation, "::warning::");
const noHoldNoRequirement = decide({ label: "ADMIN SURFACE UNMEASURED", reason: "no account.", required: false, today: TODAY, holdUntil: "" });
assert.equal(noHoldNoRequirement.annotation, "::notice::", "with no requirement and no hold there is nothing to warn about");

// 3. Only the restriction is excused: another failure wearing its shape is not.
assert.ok(isRestriction('cache version bump answered HTTP 402: {"message":"Service for this project is restricted'));
assert.ok(isRestriction("exceed_egress_quota"));
assert.ok(!isRestriction("cache version bump answered HTTP 500"), "a 500 is not the restriction");
assert.ok(!isRestriction("the password grant for ADMIN_SWEEP_EMAIL answered 400"));

// 4. Every restricted step carries the same date, and none of them decides on its own.
const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");
const dates = workflow.match(/(ADMIN_SWEEP_HOLD_UNTIL|ADMIN_DATA_PROBE_HOLD_UNTIL|CACHE_RETIRE_HOLD_UNTIL|SMOKE_HOLD_UNTIL): "(\d{4}-\d{2}-\d{2})"/g) ?? [];
const distinct = new Set(dates.map((line) => line.split('"')[1]));
assert.equal(distinct.size, 1, `every restricted step must carry one date, found ${[...distinct].join(", ")}`);
assert.equal([...distinct][0], HOLD);
assert.ok(dates.length >= 5, `expected a hold on the probe, the mint, the sweep, the smoke and the cache retirement, found ${dates.length}`);

const mint = readFileSync("scripts/mint-admin-sweep-cookie.mjs", "utf8");
assert.match(mint, /from "\.\/ci\/restriction-hold\.mjs"/, "the mint step must decide through the shared module");
assert.match(mint, /ADMIN_SWEEP_HOLD_UNTIL/, "the mint step must read the hold the sweep reads");
assert.match(mint, /required: REQUIRED/, "the mint step must keep ADMIN_SWEEP_REQUIRED meaningful");

const bump = readFileSync("scripts/ci/bump-cache-version.mjs", "utf8");
assert.match(bump, /--hold-until/, "the cache retirement must accept the hold");
assert.match(bump, /isRestriction\(message\)/, "and must hold the restriction rather than every failure");

const sweepStep = workflow.slice(workflow.indexOf("Contrast sweep on the admin surface"));
assert.match(sweepStep.slice(0, 6000), /node scripts\/ci\/restriction-hold\.mjs/, "the sweep must decide through the same module, not its own copy of the sentence");
assert.match(workflow, /bump-cache-version\.mjs --hold-until "\$\{CACHE_RETIRE_HOLD_UNTIL:-\}"/, "the deploy must pass the hold to the bump");

const smoke = readFileSync("scripts/postdeploy-smoke.mjs", "utf8");
assert.match(smoke, /from "\.\/ci\/restriction-hold\.mjs"/, "the post-deploy smoke signs in with the same grant and must hold the same way");
assert.match(smoke, /SMOKE_HOLD_UNTIL/, "and must read its own hold variable from the step that runs it");

console.log("restriction hold: one date, one sentence, every restricted step - and it expires by itself");

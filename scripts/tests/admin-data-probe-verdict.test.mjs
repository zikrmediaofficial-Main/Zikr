#!/usr/bin/env node
/**
 * The admin data probe's verdict, proved four ways.
 *
 * The step this replaces read the status code and nothing else, so a 503 carrying the Worker's own
 * {"ok":false,"code":"read_failed"} was reported as "refused before it reached the Worker" - the
 * right colour for the wrong reason, pointing the next reader at the edge. These cases pin the
 * body-based decision and the hold's two edges: the day it is written for, and the day it has
 * passed.
 */
import assert from "node:assert/strict";
import { classifyProbe, decide, holdState, workerBody } from "../ci/admin-data-probe-verdict.mjs";

const WORKER_READ_FAILED = JSON.stringify({ ok: false, code: "read_failed" });
const WORKER_OK = JSON.stringify({ ok: true, commit: "0df3c7a2" });
const EDGE_CHALLENGE = "<!DOCTYPE html><html><head><title>Just a moment...</title></head></html>";
const EDGE_BARE = "error code: 1027";

// 1. A 503 whose body is the Worker's own answer is the Worker, not the edge.
assert.equal(workerBody(WORKER_READ_FAILED)?.code, "read_failed");
assert.equal(classifyProbe({ code: "503", body: WORKER_READ_FAILED }), "worker-error");
assert.equal(classifyProbe({ code: "200", body: WORKER_OK }), "ok");
// A 200 is not a pass when the Worker's own body says it failed.
assert.equal(classifyProbe({ code: "200", body: WORKER_READ_FAILED }), "worker-error");
// A 200 with nothing readable in it is not a measurement either.
assert.equal(classifyProbe({ code: "200", body: "" }), "unreadable");
assert.equal(classifyProbe({ code: "200", body: "<html>ok</html>" }), "unreadable");

// 2. An edge challenge or a bare error code is a refusal, whatever the status.
assert.equal(classifyProbe({ code: "503", body: EDGE_CHALLENGE }), "edge-refused");
assert.equal(classifyProbe({ code: "1027", body: EDGE_BARE }), "edge-refused");
assert.equal(classifyProbe({ code: "000", body: "" }), "edge-refused");

// 3. The hold: in force on its own day, expired the day after, and nothing when it is malformed.
assert.equal(holdState({ today: "2026-12-22", holdUntil: "2027-01-06" }), "held");
assert.equal(holdState({ today: "2027-01-06", holdUntil: "2027-01-06" }), "held");
assert.equal(holdState({ today: "2027-01-07", holdUntil: "2027-01-06" }), "expired");
// The past-date case: 2026-01-06 is a year before the restriction it is meant to cover, and a
// hold written that way holds nothing. It must not read as "held" just because a date is present.
assert.equal(holdState({ today: "2026-12-22", holdUntil: "2026-01-06" }), "expired");
assert.equal(holdState({ today: "2026-12-22", holdUntil: "" }), "unset");
assert.equal(holdState({ today: "2026-12-22", holdUntil: "6 January 2027" }), "unset");

// 4. What the deploy does with each: a held read failure warns and does not block; the same
//    failure after the hold fails; a refusal at the edge fails even inside the hold.
const held = decide({ code: "503", body: WORKER_READ_FAILED, today: "2026-12-22", holdUntil: "2027-01-06" });
assert.equal(held.exitCode, 0);
assert.equal(held.annotation, "::warning::");
assert.match(held.message, /HELD UNTIL 2027-01-06/);
assert.match(held.message, /read_failed/);
assert.match(held.message, /NOT a pass/);

const expired = decide({ code: "503", body: WORKER_READ_FAILED, today: "2027-01-07", holdUntil: "2027-01-06" });
assert.equal(expired.exitCode, 1);
assert.equal(expired.annotation, "::error::");

const pastDate = decide({ code: "503", body: WORKER_READ_FAILED, today: "2026-12-22", holdUntil: "2026-01-06" });
assert.equal(pastDate.exitCode, 1, "a hold written for last January must not excuse today's failure");
assert.equal(pastDate.annotation, "::error::");

const refusedDuringHold = decide({ code: "503", body: EDGE_CHALLENGE, today: "2026-12-22", holdUntil: "2027-01-06" });
assert.equal(refusedDuringHold.exitCode, 1, "the hold covers the Supabase read failure, not a refusal at the edge");
assert.match(refusedDuringHold.message, /refused before it reached the Worker/);

const pass = decide({ code: "200", body: WORKER_OK, today: "2026-12-22", holdUntil: "2027-01-06" });
assert.equal(pass.exitCode, 0);
assert.equal(pass.annotation, "::notice::");

console.log("admin data probe verdict: the body names the layer, and the hold expires by itself");

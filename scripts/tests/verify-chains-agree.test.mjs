#!/usr/bin/env node
// A check that runs on one verification path and not the other is a check that can go red after the merge.
//
// The Quality Gate runs `pnpm verify` on main and, since 2026-12-14, on every pull request too
// (see the assertion and the note above it in scripts/verify-ci-architecture.mjs). `verify:pr` is the
// narrower chain pull requests used before that change. Four checks lived only in verify:pr -
// admin:settings:check, omnis:config-inventory:check, control-plane:check and narrative:check - so the
// narrative corpus check could fail on main while the full gate reported success, which is the exact
// failure the 2026-12-14 change was written to stop.
//
// This test keeps the two chains from drifting apart in that direction again. It is one-directional on
// purpose: `verify` may carry checks that the pull-request chain does not, and does.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));

const steps = (name) =>
  pkg.scripts[name]
    .split("&&")
    .map((step) => step.trim())
    .filter(Boolean);

const full = steps("verify");
const pullRequest = steps("verify:pr");
const inFull = new Set(full);
const missing = pullRequest.filter((step) => !inFull.has(step));

assert.deepEqual(
  missing,
  [],
  `these steps run in verify:pr and never in verify, so a failure in them first shows up after the merge: ${missing.join(", ")}`,
);

console.log(`verify chains agree: all ${pullRequest.length} pull-request steps are in the ${full.length}-step full suite`);

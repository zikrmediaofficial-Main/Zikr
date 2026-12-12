#!/usr/bin/env node
/**
 * Per-pull-request weight check for the public Worker.
 *
 * The deploy's size gate runs after everything has merged and blocks a release; this runs on
 * the pull request and blocks the merge that would have caused it. It checks the two numbers
 * that matter, and they are not the same number:
 *
 *   handler bytes     the startup weight a Worker carries whether or not a request needs it
 *   startup time      the thing that actually failed on 2026-12-10 (`10021 Script startup
 *                     exceeded CPU time limit`), measured by uploading a version and reading
 *                     what Cloudflare reports. The ceiling is 1,000 ms on every plan.
 *
 * Usage:
 *   node scripts/check-bundle-weight.mjs --handler .open-next/server-functions/default/handler.mjs \
 *     --baseline 33000000 [--startup-ms 260] [--baseline-startup-ms 241]
 *
 * Fails when the handler grows by more than --max-growth (default 250 KB) over the baseline,
 * or when a startup sample exceeds the 1,000 ms platform ceiling, or when startup regresses by
 * more than --max-startup-growth (default 25 percent) over the baseline.
 */
import { existsSync, statSync } from "node:fs";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};

const handlerPath = arg("handler", ".open-next/server-functions/default/handler.mjs");
const baseline = Number(arg("baseline", "0"));
const maxGrowth = Number(arg("max-growth", String(250 * 1024)));
const startupMs = Number(arg("startup-ms", "0"));
const baselineStartupMs = Number(arg("baseline-startup-ms", "0"));
const maxStartupGrowth = Number(arg("max-startup-growth", "0.25"));
const STARTUP_CEILING_MS = 1000;

const problems = [];

if (!existsSync(handlerPath)) {
  problems.push(`no handler at ${handlerPath}; the build did not produce a server bundle`);
} else {
  const bytes = statSync(handlerPath).size;
  const mb = (bytes / 1048576).toFixed(2);
  console.log(`handler: ${mb} MB (${bytes} bytes)`);
  if (baseline > 0) {
    const delta = bytes - baseline;
    console.log(`baseline: ${(baseline / 1048576).toFixed(2)} MB, change ${(delta / 1024).toFixed(1)} KiB`);
    if (delta > maxGrowth) {
      problems.push(`the handler grew ${(delta / 1024).toFixed(1)} KiB over the baseline, past the ${(maxGrowth / 1024).toFixed(0)} KiB a pull request may add`);
    }
  } else {
    console.log("no baseline given, so only the absolute numbers are checked");
  }
}

if (startupMs > 0) {
  console.log(`startup: ${startupMs} ms (ceiling ${STARTUP_CEILING_MS} ms)`);
  if (startupMs >= STARTUP_CEILING_MS) {
    problems.push(`startup took ${startupMs} ms, at or past the ${STARTUP_CEILING_MS} ms platform ceiling`);
  }
  if (baselineStartupMs > 0 && startupMs > baselineStartupMs * (1 + maxStartupGrowth)) {
    problems.push(`startup regressed from ${baselineStartupMs} ms to ${startupMs} ms, past the ${Math.round(maxStartupGrowth * 100)} percent a pull request may add`);
  }
} else {
  console.log("no startup sample given, so startup is not checked on this run");
}

if (problems.length) {
  console.error("check-bundle-weight: this change makes the public Worker heavier than it may be:");
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log("check-bundle-weight: within budget");

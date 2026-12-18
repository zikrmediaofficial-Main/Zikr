#!/usr/bin/env node
/**
 * The audits a new route or a new workflow meets in CI, run in one pass, locally.
 *
 * Why this exists: on 18 December one placement route took SIX gate rounds to land - resource cost,
 * the canonical permission matrix, the human-readable matrix doc, the handler guards, the route
 * inventory count, and the platform route list. Every finding was real. What was wrong was the shape:
 * six audits in sequence over twenty minutes, one finding per push, so six fixes took six rounds.
 *
 * This runs the SAME scripts the gate runs, not copies of them, and reports every failure at once.
 * A local script that drifts from CI is worse than no script, so each entry below names the gate's
 * own command; if a command moves, this file moves with it and scripts/tests/route-audit-local.test.mjs
 * fails when a listed command is not in the gate.
 *
 * Usage: node scripts/audit-route-change.mjs [--verbose]
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

/** The gate's own commands, by the audit they perform. Names come from quality-gate.yml. */
export const ROUTE_AUDITS = [
  {
    name: "resource cost",
    command: "node",
    args: ["scripts/resource-gate.mjs", "code"],
    gate: { kind: "workflow", text: "node scripts/resource-gate.mjs code" },
    fixes: "add `// resource-gate: cost requests=<n> bytes=<n>` to the new route",
  },
  {
    name: "dependency budget",
    command: "node",
    args: ["scripts/resource-gate.mjs", "deps"],
    gate: { kind: "workflow", text: "node scripts/resource-gate.mjs deps" },
    fixes: "a new dependency must fit the declared budget",
  },
  {
    name: "canonical permission matrix and handler guards",
    command: "node",
    args: ["scripts/verify-admin-api-guards.mjs"],
    gate: { kind: "script", name: "admin:api:check" },
    fixes: "declare the handler in CANONICAL_API_GUARDS and make the handler call those guards",
  },
  {
    name: "platform route inventory",
    command: "node",
    args: ["scripts/verify-platform-routes.mjs"],
    gate: { kind: "script", name: "routes:check" },
    fixes: "update EXPECTED_PLATFORM_PAGES / EXPECTED_PLATFORM_APIS in scripts/platform-route-baseline.mjs",
  },
  {
    name: "public admin reads",
    command: "node",
    args: ["scripts/verify-public-admin-reads.mjs"],
    gate: { kind: "workflow", text: "node scripts/verify-public-admin-reads.mjs" },
    fixes: "a public route must not read through the admin helper",
  },
];

// Only run when invoked directly. Importing this module - the test does, to check its list against
// the gate - must not execute the audits and must not call process.exit: that is what made
// route-audit-local.test.mjs fail with no output at all and blocked every deploy on 2026-12-18.
const invokedDirectly = import.meta.url === `file://${process.argv[1]}`;

const verbose = process.argv.includes("--verbose");
const results = [];

if (invokedDirectly) {
for (const audit of ROUTE_AUDITS) {
  const started = Date.now();
  const run = spawnSync(audit.command, audit.args, { encoding: "utf8", timeout: 240000 });
  const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
  // "Cannot find package" is the environment, not the code: an audit that needs node_modules and
  // has none has not run, and reporting that as a finding would send someone to fix a route that is
  // fine. It is named as unavailable so a local run never claims more than it did.
  const unavailable = /Cannot find (package|module)|ERR_MODULE_NOT_FOUND/.test(output);
  results.push({
    ...audit,
    ok: unavailable ? null : run.status === 0,
    unavailable,
    ms: Date.now() - started,
    output,
  });
}

const failed = results.filter((result) => result.ok === false);
const skipped = results.filter((result) => result.ok === null);
for (const result of results) {
  const label = result.ok === null ? "SKIP" : result.ok ? "ok  " : "FAIL";
  console.log(`${label}  ${result.name}  (${result.ms} ms)`);
  if (result.ok === false || verbose) {
    for (const line of result.output.split("\n").filter(Boolean).slice(-12)) console.log(`      ${line}`);
  }
}

if (failed.length === 0) {
  console.log(
    skipped.length === 0
      ? `\nall ${results.length} route audits passed`
      : `\n${results.length - skipped.length} of ${results.length} audits passed; ${skipped.length} could not run here (no node_modules) and were NOT checked`,
  );
  process.exit(skipped.length === 0 ? 0 : 2);
}

console.log(`\n${failed.length} of ${results.length} audits failed. Each one is a real finding; they are listed together so they can be fixed in one pass rather than one push per finding:`);
for (const result of failed) {
  console.log(`  - ${result.name}: ${result.fixes}`);
  // The audit's own findings, which name the file and the line. A summary that says "the new route"
  // without saying which one sends the reader to grep, which is what the deploy gate's log did on
  // 2026-12-18 while three lanes hunted for a route the audit already knew the name of.
  const findings = result.output
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("- ") || line.startsWith("❌") || line.startsWith("error "));
  for (const finding of findings.slice(0, 12)) console.log(`      ${finding}`);
}
process.exit(1);
}

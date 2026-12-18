// The local audit must run the gate's own commands, not a copy of them. A local script that drifts
// from CI is worse than no script: it says "all six passed" while the gate fails on a seventh.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ROUTE_AUDITS } from "../audit-route-change.mjs";

const gate = readFileSync(".github/workflows/quality-gate.yml", "utf8");

for (const audit of ROUTE_AUDITS) {
  const invocation = `${audit.command} ${audit.args.join(" ")}`;
  assert.ok(
    gate.includes(invocation),
    `the gate runs this audit too: ${invocation}`,
  );
}

// Every audit says how to fix its own failure. A check that fails without saying what to do is a
// check that costs a round trip to read the source.
for (const audit of ROUTE_AUDITS) {
  assert.ok(audit.fixes && audit.fixes.length > 10, `${audit.name} says how to fix it`);
}

console.log(`route-audit-local: ok — ${ROUTE_AUDITS.length} audits, each one the gate's own command`);

// The local audit must run the gate's own commands, not a copy of them. A local script that drifts
// from CI is worse than no script: it says "all six passed" while the gate fails on a seventh.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ROUTE_AUDITS } from "../audit-route-change.mjs";

const gate = readFileSync(".github/workflows/quality-gate.yml", "utf8");
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const verifyChain = `${pkg.scripts["verify:pr"] ?? ""} ${pkg.scripts.verify ?? ""}`;

for (const audit of ROUTE_AUDITS) {
  if (audit.gate.kind === "workflow") {
    assert.ok(
      gate.includes(audit.gate.text),
      `the gate runs this audit too: ${audit.gate.text}`,
    );
  } else {
    // Reached through a package.json script the gate's verify chain runs. Assert BOTH halves: the
    // script exists, and the chain runs it - a script nobody runs is not a gate.
    assert.ok(pkg.scripts[audit.gate.name], `package.json defines ${audit.gate.name}`);
    assert.ok(
      verifyChain.includes(audit.gate.name),
      `the gate's verify chain runs ${audit.gate.name}`,
    );
    assert.ok(gate.includes("pnpm verify"), "the gate runs the verify chain");
  }
}

// Every audit says how to fix its own failure. A check that fails without saying what to do is a
// check that costs a round trip to read the source.
for (const audit of ROUTE_AUDITS) {
  assert.ok(audit.fixes && audit.fixes.length > 10, `${audit.name} says how to fix it`);
}

console.log(`route-audit-local: ok — ${ROUTE_AUDITS.length} audits, each one the gate's own command`);

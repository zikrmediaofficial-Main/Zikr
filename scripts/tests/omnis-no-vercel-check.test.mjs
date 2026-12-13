import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// The stack is Cloudflare-only. A panel check that reports on Vercel is reporting on something
// that should not exist, so it was removed rather than repaired. The other half of the same rule:
// a check that cannot see has to say why, not "source not available".
const deps = readFileSync("src/features/admin/omnis/module-dependencies.ts", "utf8");
const status = readFileSync("src/features/admin/services/omnis-module-status.ts", "utf8");
const platform = readFileSync("src/features/admin/services/platform.ts", "utf8");

test("no panel dependency reports on Vercel", () => {
  assert.doesNotMatch(deps, /vercel-deployment/);
  assert.doesNotMatch(status, /vercelDeploymentState|Vercel context/);
});

test("an unreadable GitHub check carries the reason it could not be read", () => {
  assert.match(platform, /statusesUnavailableReason/);
  assert.match(platform, /workflowsUnavailableReason/);
  assert.match(status, /statusesUnavailableReason \?\?/);
  assert.match(status, /workflowsUnavailableReason \?\?/);
  assert.doesNotMatch(status, /مصدر حالة GitHub غير متاح في هذا الفحص/);
});

test("the CI card reads check runs, which is where the CI actually writes", () => {
  assert.match(platform, /commits\/main\/check-runs/);
  assert.match(status, /github\.checksAvailable/);
  assert.match(status, /githubCommitState\(health\.github\.checksOverall\)/);
});

// The panel's rule: checked and healthy, checked and failing, and not checked at all are three
// different facts. Rendering the third as a soft version of the first is what makes a panel that
// looks like monitoring and reads like decoration.
const stateModule = readFileSync("src/features/admin/omnis/module-status.ts", "utf8");

test("a check with no source is its own state, not a quiet unknown", () => {
  assert.match(stateModule, /\| "unconfigured"/);
  assert.match(stateModule, /unconfigured: "غير مُهيّأ"/);
  assert.match(stateModule, /if \(states\.includes\("unconfigured"\)\) return "unconfigured";/);
  assert.match(status, /tokenConfigured/);
  assert.match(status, /"unconfigured"/);
});

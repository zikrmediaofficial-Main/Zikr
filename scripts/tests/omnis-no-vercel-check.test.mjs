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

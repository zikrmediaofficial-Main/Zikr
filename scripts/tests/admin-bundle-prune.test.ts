/**
 * Admin bundle prune gate.
 *
 * zikr-admin answers only /admin* and /api/admin*, but its bundle is built from
 * the full app. On 2026-12-09 Cloudflare refused that bundle with
 * `10021 Script startup exceeded CPU time limit` on source that had deployed
 * hours earlier, because startup CPU sat on the ceiling instead of under it.
 *
 * This test holds three things in place: the build prunes the admin tree, the
 * prune runs before the admin build rather than after it, and the guard fails
 * a bundle that still carries the public surface or has grown past its budget.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");

const pruneAt = workflow.indexOf("node scripts/prune-admin-build.mjs");
const adminBuildAt = workflow.indexOf("name: OpenNext build");
const guardAt = workflow.indexOf("node scripts/verify-admin-bundle.mjs");
const adminDeployAt = workflow.indexOf("name: Deploy the admin worker");
const restoreAt = workflow.indexOf("name: Restore the full tree");

assert.ok(pruneAt > -1, "the deploy job must prune the admin tree before building it");
assert.ok(adminBuildAt > -1, "the deploy job must build the admin worker");
assert.ok(
  pruneAt < adminBuildAt,
  "the admin prune must run before the admin build, or the bundle still carries the public surface",
);
assert.ok(guardAt > -1, "the deploy job must assert the admin bundle before uploading it");
assert.ok(
  guardAt < adminDeployAt,
  "the admin bundle assertion must run before the admin deploy: Cloudflare rejects an over-budget bundle after the upload, which is too late to save the release",
);
// The admin Worker deploys after the public one since 2026-12-12, so the tree is restored
// before both. What this assertion protects is unchanged: the public build must run on a
// restored tree, or the public Worker ships without its routes. The admin build is kept in
// $RUNNER_TEMP across that restore and deployed from the copy.
const publicBuildAt = workflow.indexOf("name: Build the public worker without the admin surface");
const preserveAt = workflow.indexOf("name: Preserve the admin build");
assert.ok(preserveAt > -1 && preserveAt < restoreAt, "the admin build must be preserved before the tree is restored, or there is nothing to deploy later");
assert.ok(
  restoreAt < publicBuildAt,
  "the tree must be restored before the public build, or the public worker ships without its routes",
);

// The prune reports what it would remove and keeps the admin surface.
const dryRun = execFileSync("node", ["scripts/prune-admin-build.mjs", "--dry-run"], { encoding: "utf8" });
assert.match(dryRun, /removed \d+ paths/, "the prune must report what it removed");
assert.match(dryRun, /src\/app\/\(ar\)\/kids/, "the public kids section must be pruned from the admin build");
assert.ok(
  !/src\/app\/\(ar\)\/admin\n/.test(dryRun),
  "the prune must never remove the admin surface itself",
);

// The prune must yield to the build's own verifiers. Release 11 died at the
// admin build because the prune removed source that `pnpm build` checks before
// it compiles anything, so the build aborted with "Offline Library page does not
// render client component" and wrangler never ran. Every source path the
// offline-content verifier requires must survive the prune.
const offlineVerifier = stripComments(stripComments(readFileSync("scripts/verify-offline-content.mjs", "utf8")));
const requiredSources = [...offlineVerifier.matchAll(/'(src\/app\/[^']+)'/g)].map((m) => m[1]);
assert.ok(requiredSources.length > 0, "the offline-content verifier must require source files for this test to mean anything");
for (const required of requiredSources) {
  assert.ok(existsSync(required), `the offline-content verifier requires ${required}, which is not in the tree`);
  assert.ok(
    !dryRun.includes(`- ${required}\n`),
    `the prune removes ${required}, which the build's offline-content verifier requires: the admin build would abort before the deploy step`,
  );
}

// The prune is dependency-aware. Shared feature code imports server actions that
// live inside public routes; deleting them made the admin build fail type
// checking with TS7031, after the payload fix had already been made. A route a
// surviving file imports must stay, and the run must name the file that kept it.
// The example was src/app/(ar)/wird until 2026-12-14, when the wird progress actions moved to
// /api/wird/progress and the hook stopped importing that route. The rule under test did not
// change; the file that exercises it did. This one is imported by surviving feature code today,
// so it is the one that must be kept and named.
assert.match(
  dryRun,
  /\+ src\/app\/\(ar\)\/favorites \(imported by src\/features\/quran\/components\/bookmark-button\.tsx\)/,
  "the prune must keep a public route that surviving feature code imports, and say which file kept it",
);
assert.ok(
  !dryRun.includes("- src/app/(ar)/favorites\n"),
  "the prune must never remove a route that surviving code imports: the admin build would fail type checking",
);

// The guard passes a pruned bundle and fails a bundle that carries the public surface.
function fixture(withPublic: boolean, handlerMb: number): string {
  const root = mkdtempSync(join(tmpdir(), "admin-bundle-"));
  const serverDefault = join(root, "server-functions", "default");
  mkdirSync(join(serverDefault, ".next", "server", "app", "(ar)", "admin"), { recursive: true });
  writeFileSync(join(serverDefault, "handler.mjs"), Buffer.alloc(Math.round(handlerMb * 1048576)));
  if (withPublic) {
    mkdirSync(join(serverDefault, ".next", "server", "app", "ar", "kids"), { recursive: true });
  }
  return root;
}

execFileSync("node", ["scripts/verify-admin-bundle.mjs", fixture(false, 12)], { encoding: "utf8" });

assert.throws(
  () => execFileSync("node", ["scripts/verify-admin-bundle.mjs", fixture(true, 12)], { encoding: "utf8", stdio: "pipe" }),
  "a bundle that still carries a public route must fail the guard",
);

assert.throws(
  () => execFileSync("node", ["scripts/verify-admin-bundle.mjs", fixture(false, 40)], { encoding: "utf8", stdio: "pipe" }),
  "a bundle over the startup budget must fail the guard",
);

console.log("admin-bundle-prune: the admin build is pruned, asserted before upload, and restored for the public build");

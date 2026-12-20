/**
 * The proof for scripts/verify-suite-jobs-build-their-inputs.mjs, and for the dependency it encodes.
 *
 * The guard refuses a workflow job that runs pnpm verify:pr without first building what the suite
 * reads. Two things have to be true for that guard to be worth running, and neither is a comment:
 *
 *   A. the guard can fail - driven against a scratch tree, it refuses a job that skips the steps,
 *      accepts one that has them, and fails closed on a tree it cannot read;
 *   B. the dependency is real - the suite's reader is run against a tree where the generated bundle
 *      was never built, and it fails naming that file. This is the part that matters most. A guard
 *      can be satisfied by a fixture; only running the real reader proves the file is needed.
 *
 * Case B is why this test exists rather than a note in the workflow: on 2026-12-19 and 2026-12-20
 * three jobs failed on public/content-bundles/article-files.json, and each was found by burning a
 * merge. The release one failed after the credentials, the owner-identity check and the schema
 * checks had all passed.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const GUARD = resolve("scripts/verify-suite-jobs-build-their-inputs.mjs");
const WORKFLOWS = ".github/workflows";

const runGuard = (cwd) => {
  const result = spawnSync(process.execPath, [GUARD], { cwd, encoding: "utf8" });
  return { status: result.status, out: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim() };
};

const WITH_STEPS = `name: scratch
on: workflow_dispatch
jobs:
  suite:
    runs-on: ubuntu-latest
    steps:
      - name: Install the tools the suite shells out to
        run: |
          sudo apt-get install -y -qq ripgrep ffmpeg
      - name: Generate the content bundles
        run: node scripts/build-content-bundles.mjs
      - name: Run the suite
        run: pnpm verify:pr
`;

const WITHOUT_STEPS = `name: scratch
on: workflow_dispatch
jobs:
  suite:
    runs-on: ubuntu-latest
    steps:
      - name: Run the suite
        run: pnpm verify:pr
`;

// --- A. the guard can fail, and can pass -----------------------------------
{
  const root = mkdtempSync(join(tmpdir(), "suite-inputs-guard-"));
  try {
    const tree = join(root, "tree");
    mkdirSync(join(tree, WORKFLOWS), { recursive: true });

    // No workflow directory contents at all: a guard that verified nothing must refuse.
    const empty = runGuard(tree);
    assert.notEqual(empty.status, 0, "the guard passed a tree with no workflows in it, so it verified nothing");
    assert.match(empty.out, /verified nothing/i);

    // A job that runs the suite with none of the steps: refused, and it names all three.
    writeFileSync(join(tree, WORKFLOWS, "scratch.yml"), WITHOUT_STEPS, "utf8");
    const refused = runGuard(tree);
    assert.notEqual(refused.status, 0, "the guard accepted a job that runs pnpm verify:pr with no input steps");
    assert.match(refused.out, /scratch\.yml/);
    assert.match(refused.out, /build-content-bundles/);
    assert.match(refused.out, /ripgrep/);
    assert.match(refused.out, /ffmpeg/);

    // The same job with the steps present: accepted. Without this case the guard could be a step
    // that always fails, which is indistinguishable from a guard when only the failure is seen.
    writeFileSync(join(tree, WORKFLOWS, "scratch.yml"), WITH_STEPS, "utf8");
    const accepted = runGuard(tree);
    assert.equal(accepted.status, 0, `the guard refused a job that does build its inputs: ${accepted.out}`);

    // The real workflows: whatever is on this tree must satisfy it.
    cpSync(WORKFLOWS, join(tree, WORKFLOWS), { recursive: true });
    rmSync(join(tree, WORKFLOWS, "scratch.yml"));
    const real = runGuard(tree);
    assert.equal(real.status, 0, `a real workflow runs the suite without building its inputs: ${real.out}`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// --- B. the dependency is real, proved by running the reader without it ----
{
  const root = mkdtempSync(join(tmpdir(), "suite-inputs-reader-"));
  try {
    // A tree that has everything the reader needs except the generated bundle.
    mkdirSync(join(root, "public"), { recursive: true });
    for (const entry of readdirSync("public")) {
      if (entry === "content-bundles") continue;
      symlinkSync(resolve("public", entry), join(root, "public", entry));
    }
    symlinkSync(resolve("content"), join(root, "content"));
    symlinkSync(resolve("node_modules"), join(root, "node_modules"));
    cpSync("package.json", join(root, "package.json"));

    const reader = spawnSync(
      process.execPath,
      ["--import", "tsx", resolve("scripts/tests/article-english-body.test.ts")],
      { cwd: root, encoding: "utf8" },
    );
    const out = `${reader.stdout ?? ""}${reader.stderr ?? ""}`;

    assert.notEqual(reader.status, 0, "the reader passed on a tree where the bundle was never built, so the step the guard requires is not actually required");
    assert.match(out, /article-files\.json/, "the reader failed without naming public/content-bundles/article-files.json, so this proof cannot tell a missing input from any other failure");
    assert.match(out, /ENOENT|no such file/i);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

console.log("suite jobs build their inputs: the guard refuses a job that skips them, accepts one that has them, and the reader fails on the real missing file.");

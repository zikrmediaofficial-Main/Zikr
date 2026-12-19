#!/usr/bin/env node
/**
 * The workflow path guard's assertion is proved here, on every pull request, instead of by hand.
 *
 * scripts/verify-workflow-script-paths.mjs fails a pull request when a workflow names a script path
 * that does not exist. Its done condition was always "delete a file and watch the PR go red", and on
 * 2026-12-19 nobody could point at a single red run: across the previous 300 Quality Gate runs the
 * step had never failed, so the guard was armed and never seen to fire. A guard nobody has watched
 * fail is a guard you are trusting on faith.
 *
 * So the proof runs where runs happen. It copies the workflows into a scratch tree and drives the
 * real guard against it, extracting nothing and restating nothing: the guard under test is the file
 * the gate runs. Four cases, because "it failed" alone cannot tell a guard from a step that always
 * fails:
 *
 *   1. every referenced path missing -> refused, and it names what is missing;
 *   2. those paths created -> accepted (the guard is not a step that fails everything);
 *   3. one of them deleted -> refused, and it names that one;
 *   4. no workflow directory at all -> refused with "verified nothing" (it fails closed rather than
 *      passing a tree it could not read).
 *
 * It fails closed: if the guard cannot be found, or a case produces the wrong answer, this exits
 * non-zero. A proof that passes because it did not run is the defect it was written to catch.
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const GUARD = resolve("scripts/verify-workflow-script-paths.mjs");
const WORKFLOWS = ".github/workflows";

function guard(cwd) {
  const result = spawnSync(process.execPath, [GUARD], { cwd, encoding: "utf8" });
  return { status: result.status, out: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim() };
}

function fail(name, detail, out) {
  console.error(`::error::workflow path guard-proof: ${name} did not behave. ${detail}`);
  if (out) console.error(out.split("\n").slice(-12).join("\n"));
  process.exit(1);
}

const root = mkdtempSync(join(tmpdir(), "workflow-path-guard-"));
try {
  const tree = join(root, "tree");
  cpSync(WORKFLOWS, join(tree, WORKFLOWS), { recursive: true });

  // 1. Nothing exists yet: the guard must refuse, and it must say which paths it looked for.
  const bare = guard(tree);
  if (bare.status === 0) fail("case 1 (every path missing)", "it exited 0 on a tree with no scripts at all.", bare.out);
  const missing = [...bare.out.matchAll(/MISSING (\S+)\s+referenced by (\S+)/g)].map(match => match[1]);
  if (missing.length === 0) fail("case 1 (every path missing)", "it exited non-zero without naming a single missing path, so this proof cannot tell a refusal from a crash.", bare.out);

  // 2. Create exactly what it asked for: the same guard must now accept the tree.
  for (const path of new Set(missing)) {
    mkdirSync(dirname(join(tree, path)), { recursive: true });
    writeFileSync(join(tree, path), "// placeholder written by verify-workflow-script-paths-proof.mjs\n", "utf8");
  }
  const satisfied = guard(tree);
  if (satisfied.status !== 0) fail("case 2 (every path present)", "it still refused a tree where every referenced path exists, so it fails everything and proves nothing.", satisfied.out);

  // 3. Delete one of them: the guard must refuse again, and name that path.
  const victim = [...new Set(missing)][0];
  rmSync(join(tree, victim));
  const broke = guard(tree);
  if (broke.status === 0) fail("case 3 (one path deleted)", `it exited 0 after ${victim} was deleted.`, broke.out);
  if (!broke.out.includes(victim)) fail("case 3 (one path deleted)", `it refused but never named ${victim}.`, broke.out);

  // 4. A tree it cannot read is a refusal, never a pass.
  const empty = join(root, "empty");
  mkdirSync(empty, { recursive: true });
  const nothing = guard(empty);
  if (nothing.status === 0) fail("case 4 (no workflows to read)", "it exited 0 on a tree with no workflow directory.", nothing.out);
  if (!/verified nothing/.test(nothing.out)) fail("case 4 (no workflows to read)", "it refused without saying it verified nothing.", nothing.out);

  console.log(`workflow path guard-proof passed: ${new Set(missing).size} referenced path(s) refused when absent, accepted when present, and ${victim} refused again when deleted alone.`);
} finally {
  rmSync(root, { recursive: true, force: true });
}

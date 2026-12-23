#!/usr/bin/env node
/**
 * Prove the workflow Supabase REST guard refuses a newly added path and accepts the clean tree
 * again after that path is removed. The same executable used by the quality gate is exercised.
 */
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const GUARD = resolve("scripts/verify-workflow-supabase-rest.mjs");
const WORKFLOWS = ".github/workflows";
const scratch = mkdtempSync(join(tmpdir(), "workflow-supabase-rest-proof-"));
const copy = join(scratch, "workflows");

function runGuard() {
  const result = spawnSync(process.execPath, [GUARD, copy], { encoding: "utf8" });
  return { status: result.status, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

try {
  cpSync(WORKFLOWS, copy, { recursive: true });

  const clean = runGuard();
  assert.equal(clean.status, 0, `the copied workflows should pass before the regression is added:\n${clean.output}`);

  const injected = join(copy, "unreviewed-rest-path.yml");
  writeFileSync(
    injected,
    [
      "name: REST guard regression",
      "on: workflow_dispatch",
      "jobs:",
      "  probe:",
      "    runs-on: ubuntu-latest",
      "    steps:",
      "      - run: curl \"$SUPABASE_URL/rest/v1/videos?select=id&limit=1\"",
      "",
    ].join("\n"),
    "utf8",
  );

  const red = runGuard();
  assert.notEqual(red.status, 0, "the guard must fail after a workflow gains a REST path");
  assert.match(red.output, /unallowlisted Supabase REST path/);
  assert.match(red.output, /unreviewed-rest-path\.yml/);

  rmSync(injected);
  const restored = runGuard();
  assert.equal(restored.status, 0, `removing the added REST path should restore the clean result:\n${restored.output}`);

  console.log("workflow Supabase REST guard-proof passed: a workflow with a new /rest/v1 URL failed, and removing it returned the copied workflows to green.");
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

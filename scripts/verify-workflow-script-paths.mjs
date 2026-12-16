#!/usr/bin/env node
/**
 * Every script path a workflow names has to exist, unless the workflow is what writes it.
 *
 * A workflow that references a file nobody wrote dies on its first fire, and in a list of red
 * squares it looks exactly like a workflow reporting a real problem, so nobody opens it.
 * site-health sat red for thirty consecutive fires before anyone looked.
 *
 * This reads every file in .github/workflows, extracts every repo-relative path under scripts/,
 * and fails if one of them is neither in the tree nor written by the same workflow.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const WORKFLOW_DIR = ".github/workflows";
const PATH = /(?:^|[\s"'(=:])((?:\.\/)?scripts\/[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*\.(?:mjs|cjs|js|ts|mts|cts|sh|bash|py)(?![A-Za-z0-9._-]))/g;
const WRITE = /(>|>>|tee\s+|--snapshot\s+|--out\s+|--output\s+|--write\s+|git add\s+|git diff[^|]*--\s+)$/;

if (!existsSync(WORKFLOW_DIR)) {
  console.error("workflow path guard: " + WORKFLOW_DIR + " does not exist, so this check verified nothing");
  process.exit(1);
}

const files = readdirSync(WORKFLOW_DIR).filter(name => /\.ya?ml$/.test(name)).sort();
if (files.length === 0) {
  console.error("workflow path guard: no workflow files found, so this check verified nothing");
  process.exit(1);
}

const missing = [];
const checked = new Set();
const generated = new Set();
let dynamic = 0;

for (const file of files) {
  const text = readFileSync(join(WORKFLOW_DIR, file), "utf8");
  const written = new Set();
  const referenced = new Set();

  for (const match of text.matchAll(PATH)) {
    const path = match[1].replace(/^\.\//, "");
    if (path.includes("${{") || path.includes("*")) { dynamic += 1; continue; }
    referenced.add(path);
    const before = text.slice(Math.max(0, match.index - 60), match.index);
    if (WRITE.test(before)) written.add(path);
  }

  for (const path of referenced) {
    if (written.has(path)) { generated.add(path); continue; }
    checked.add(path);
    if (!existsSync(path) || !statSync(path).isFile()) missing.push({ file, path });
  }
}

console.log(
  "workflow path guard: " + files.length + " workflow files, " + checked.size +
  " referenced script paths checked, " + generated.size + " written by their own workflow, " +
  dynamic + " dynamic path(s) skipped",
);

for (const item of missing) console.error("  MISSING " + item.path + "  referenced by " + item.file);

if (missing.length > 0) {
  console.error("workflow path guard FAILED: " + missing.length + " referenced script path(s) do not exist.");
  process.exit(1);
}
console.log("workflow path guard passed: every script path a workflow names exists or is written by it.");

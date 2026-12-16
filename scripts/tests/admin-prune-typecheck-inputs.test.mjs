import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import { NOT_IN_THE_BUNDLE, planPrune } from "../prune-admin-build.mjs";

// The invariant: nothing the admin build type checks may import a path the prune removes.
//
// `tsconfig.json` type checks every TypeScript file under src and scripts, so the admin build's
// type check compiles files the Worker never bundles. On 2026-12-16 that combination broke the
// deploy: the prune removed src/app/(ar)/kids/puzzle, scripts/tests/kids-puzzle-english.test.ts
// still imported it, and the OpenNext build died with TS2307 before anything was deployed.
//
// This asserts the property rather than the incident: for every path the prune removes, no file
// that survives the prune imports it. A new test that imports a public page fails here in seconds
// instead of in a deploy.

const SOURCE = /\.(?:ts|tsx)$/;
const SPECIFIER = /(?:from\s*|import\s*\(\s*|require\s*\(\s*)['"]([^'"]+)['"]/g;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (SOURCE.test(name)) out.push(path);
  }
  return out;
}

const { removed } = planPrune();
assert.ok(removed.length > 0, "the prune removed nothing, so this check would prove nothing");

const removedDirs = [...removed, ...NOT_IN_THE_BUNDLE];
const survivors = [...walk("src"), ...walk("scripts")].filter(
  (file) => !removedDirs.some((dir) => file === dir || file.startsWith(`${dir}/`)),
);
assert.ok(survivors.length > 0, "no source files were read, so this check would prove nothing");

const offenders = [];
for (const file of survivors) {
  const source = readFileSync(file, "utf8");
  for (const match of source.matchAll(SPECIFIER)) {
    const specifier = match[1];
    let base;
    if (specifier.startsWith("@/")) base = join("src", specifier.slice(2));
    else if (specifier.startsWith(".")) base = resolve(dirname(file), specifier);
    else continue;
    const target = relative(process.cwd(), base).replace(/\\/g, "/");
    for (const dir of removed) {
      if (target === dir || target.startsWith(`${dir}/`)) offenders.push(`${file} -> ${specifier} (${dir} is pruned)`);
    }
  }
}

assert.deepEqual(
  offenders,
  [],
  `files the admin build still type checks import paths the prune removes:\n${offenders.join("\n")}`,
);

console.log(
  `Admin prune typecheck inputs passed: ${removed.length} pruned paths, ${survivors.length} surviving source files, 0 imports into a pruned path.`,
);

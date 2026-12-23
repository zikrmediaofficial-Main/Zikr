#!/usr/bin/env node
/**
 * A build tree is complete when every module its worker imports is inside it.
 *
 * On 2026-12-23 the admin Worker failed to deploy with three of these at once:
 *
 *   Could not resolve "./.build/durable-objects/queue.js" imported by .open-next/worker.js
 *
 * The build had produced them; the artifact had not carried them. `actions/upload-artifact` skips
 * files and directories whose names begin with a dot unless `include-hidden-files: true` is set,
 * and `.build` begins with a dot, so the admin tree arrived at the deploy job without the durable
 * objects its worker imports. The public tree had the flag and shipped; the admin tree did not and
 * failed, which left production serving two different commits.
 *
 * The list of what a worker needs is not something to hardcode: it is the import lines in the
 * worker the build just produced. So this reads them - static imports, side-effect imports, dynamic
 * imports and requires - follows them inside the tree, and fails naming the first module that is
 * not there. Bare specifiers (packages) are ignored: they come from node_modules, not the tree.
 *
 * Usage: node scripts/assert-build-carries-its-imports.mjs <dir> [<dir> ...]
 */

import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

/** A tree this size is a build, not a runaway walk. The bound is here so a cycle cannot hang CI. */
const MAX_FILES = 500;

const SPECIFIER_PATTERNS = [
  // a default, named or side-effect import whose specifier starts with ./ or ../
  /(?:^|[\s;{(])import\s+(?:[^"'();]*?\s+from\s+)?["'](\.[^"']+)["']/g,
  // a re-export whose specifier starts with ./ or ../
  /\bexport\s+(?:[^"'();]*?\s+from\s+)["'](\.[^"']+)["']/g,
  // a dynamic import whose specifier starts with ./ or ../
  /\bimport\s*\(\s*["'](\.[^"']+)["']\s*\)/g,
  // a require whose specifier starts with ./ or ../
  /\brequire\s*\(\s*["'](\.[^"']+)["']\s*\)/g,
];

export function relativeSpecifiers(source) {
  const found = new Set();
  for (const pattern of SPECIFIER_PATTERNS) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(source)) !== null) found.add(match[1]);
  }
  return [...found];
}

const CANDIDATE_SUFFIXES = ["", ".js", ".mjs", ".cjs", ".json"];

function resolveInside(base, specifier) {
  const target = resolve(base, specifier);
  for (const suffix of CANDIDATE_SUFFIXES) {
    const path = target + suffix;
    if (existsSync(path) && statSync(path).isFile()) return path;
  }
  for (const suffix of [".js", ".mjs", ".cjs"]) {
    const path = join(target, "index" + suffix);
    if (existsSync(path) && statSync(path).isFile()) return path;
  }
  return null;
}

/**
 * Walk one tree from its worker and return every relative import that is not in the tree.
 *
 * @param {string} directory the build tree, the one that will be uploaded or was downloaded
 * @param {string} [entry] the worker file, relative to the tree
 * @returns {{missing: {from: string, specifier: string}[], checked: number}}
 */
export function missingImports(directory, entry = "worker.js") {
  const root = resolve(directory);
  const start = join(root, entry);
  if (!existsSync(start)) {
    return { missing: [{ from: entry, specifier: "(the worker itself)" }], checked: 0 };
  }

  const seen = new Set([start]);
  const queue = [start];
  const missing = [];
  let checked = 0;

  while (queue.length > 0 && checked < MAX_FILES) {
    const file = queue.shift();
    checked += 1;
    let source;
    try {
      source = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    for (const specifier of relativeSpecifiers(source)) {
      const resolved = resolveInside(dirname(file), specifier);
      if (!resolved) {
        missing.push({ from: file.slice(root.length + 1) || file, specifier });
        continue;
      }
      if (!seen.has(resolved) && /\.(m?js|cjs)$/.test(resolved)) {
        seen.add(resolved);
        queue.push(resolved);
      }
    }
  }

  return { missing, checked };
}

function main(argv) {
  const directories = argv.slice(2);
  if (directories.length === 0) {
    console.error("usage: node scripts/assert-build-carries-its-imports.mjs <dir> [<dir> ...]");
    process.exit(2);
  }

  let failed = 0;
  for (const directory of directories) {
    const { missing, checked } = missingImports(directory);
    if (missing.length === 0) {
      console.log(`${directory}: complete - ${checked} module(s) reachable from worker.js, every relative import present`);
      continue;
    }
    failed += 1;
    console.error(`${directory}: INCOMPLETE - ${missing.length} module(s) imported but not in the tree:`);
    for (const { from, specifier } of missing.slice(0, 20)) {
      console.error(`  ${specifier}  (imported by ${from})`);
    }
    if (missing.length > 20) console.error(`  ... and ${missing.length - 20} more`);
    console.error("");
    console.error("  A tree that is complete where it was built and incomplete here was truncated in transit:");
    console.error("  actions/upload-artifact skips dot-files and dot-directories unless the step sets");
    console.error("  include-hidden-files: true, and .build/ is one of them.");
  }
  process.exit(failed === 0 ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv);

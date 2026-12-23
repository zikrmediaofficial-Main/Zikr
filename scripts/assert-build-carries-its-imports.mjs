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
 *
 * WHAT THIS CHECKS, AND WHAT IT DOES NOT. It walks one build tree from that tree's `worker.js` and
 * checks every relative import inside it. For the admin Worker that is full coverage: wrangler.admin.jsonc
 * sets `main` to `.open-next/worker.js`, so the tree walked is the entry wrangler bundles. For the
 * public Worker it is not: wrangler.jsonc sets `main` to `worker.ts` at the repository root, and
 * worker.ts imports `.open-next/worker.js` plus eight repository modules of its own (host-guard,
 * worker-cache-policy, queue-gateway, cache-version-d1, worker-cache-token, worker-cache-store,
 * hadith-fallback-health, build-commit.generated). Those are checkout files, so they are always
 * present in the job that runs this, and the hole is small - but it is a hole, and the step name and
 * this comment say so rather than letting the check's name claim more than it does.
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
const INDEX_SUFFIXES = [".js", ".mjs", ".cjs"];

/**
 * A specifier ending in `.external` is a marker, not a file.
 *
 * The bundler emits `./lib/native-route.external` in the handler when it leaves a module external -
 * there is nothing to arrive at that path, in any tree, complete or not. A resolver that looks for
 * the specifier, .js, .mjs, .cjs, .json and an index sibling reports that marker missing every time.
 * On 2026-12-23 it did, at step 29 of deploy run 51300230091, and the tree it was checking was
 * never incomplete. So the marker is skipped, and the message below says what was looked for so a
 * reader can tell "a marker" from "a file that did not arrive".
 */
function isBundlerExternal(specifier) {
  return specifier.endsWith(".external");
}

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
      if (isBundlerExternal(specifier)) continue;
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
    console.error(`  Each specifier was looked for as itself, plus ${CANDIDATE_SUFFIXES.filter(Boolean).join(", ")},`);
    console.error(`  and as a directory with ${INDEX_SUFFIXES.map((s) => "index" + s).join(", ")}. Specifiers ending`);
    console.error("  .external are the bundler's marker for a module it left external and are not checked.");
    console.error("");
    console.error("  This says the tree does not contain those modules. It does not say why: a tree can be");
    console.error("  incomplete because it was truncated in transit, because the build never produced the");
    console.error("  module, or because the import resolves somewhere this check does not look. Read the");
    console.error("  build that produced it before choosing a cause.");
  }
  process.exit(failed === 0 ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv);

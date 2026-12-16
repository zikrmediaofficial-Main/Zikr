#!/usr/bin/env node
/**
 * Strip the admin Worker's build down to the surface it actually answers.
 *
 * `wrangler.admin.jsonc` routes only `zikrmediaofficial.dpdns.org/admin*` and
 * `/api/admin*` to `zikr-admin`, so every public route and every public asset
 * in that bundle is dead weight: it is still parsed and evaluated at Worker
 * startup, and startup CPU is what Cloudflare rejects. On 2026-12-09 the full
 * build was refused with `10021 Script startup exceeded CPU time limit` while
 * the identical source had passed hours earlier, because the bundle sits on the
 * ceiling instead of under it.
 *
 * The prune is dependency-aware. Deleting a route directory blindly breaks the
 * build two ways that both cost a release: `pnpm build`'s own verifiers read
 * source files (scripts/verify-offline-content.mjs requires the offline-library
 * page and its client), and shared feature code imports server actions that are
 * colocated inside public routes (`src/features/quran/hooks/use-quran-wird.ts`
 * imports `@/app/(ar)/wird/actions`, and deleting that module made the whole
 * build fail type checking with TS7031). So a route survives when any file that
 * survives imports something inside it, and the run says which file kept it.
 *
 * The test suite goes too. `tsconfig.json` type checks every TypeScript file under scripts, so
 * the admin build compiles the tests, and a test that imports a public page cannot resolve it
 * once that page is pruned. On 2026-12-16 `scripts/tests/kids-puzzle-english.test.ts` imported
 * `src/app/(ar)/kids/puzzle/page`, the deploy failed at the OpenNext build with TS2307, and
 * nothing shipped: the cron-trigger Worker change in that commit never reached production.
 * Tests are never part of the Worker's bundle and are never run there, so the admin build does
 * not need them. Keeping the page instead would put a public route back into the admin bundle
 * to satisfy a file that is not in it.
 *
 * Run this before the admin build, deploy the admin Worker, then restore the
 * tree with `git checkout -- .` before the public build.
 *
 * Usage: node scripts/prune-admin-build.mjs [--dry-run]
 */
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { dirname, join, relative, resolve } from "node:path";

const dryRun = process.argv.includes("--dry-run");

/** Route directories the admin panel needs: its own pages, sign-in, and the
 *  layout/error boundaries the app router requires. Everything else under
 *  src/app/(ar) is public and is removed. */
const KEEP_ROUTES = new Set(["admin", "auth", "layout.tsx", "error.tsx", "not-found.tsx"]);

/** Source files other build steps read. `pnpm build` runs
 *  scripts/verify-offline-content.mjs, which requires the offline-library page
 *  and its client and aborts the build when either is missing ("Offline Library
 *  page does not render client component", release 11). The verifiers are gates,
 *  so the prune yields to them: this one route stays in the bundle. */
const KEEP_BUILD_INPUTS = new Set(["offline-library"]);

/** API namespaces the admin panel calls. Anything outside this list is public. */
const KEEP_API = new Set(["admin", "auth", "health", "storage", "user", "site-settings", "content"]);

const SOURCE = /\.(?:ts|tsx|js|jsx|mjs|cjs)$/;
const SPECIFIER = /(?:from\s*|import\s*\(\s*|require\s*\(\s*)['"]([^'"]+)['"]/g;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (SOURCE.test(name)) out.push(path);
  }
  return out;
}

/** Every module a source file pulls in, resolved to a repo-relative path
 *  without its extension, the way the bundler resolves it. */
function importsOf(file) {
  const source = readFileSync(file, "utf8");
  const targets = [];
  for (const match of source.matchAll(SPECIFIER)) {
    const specifier = match[1];
    let base;
    if (specifier.startsWith("@/")) base = join("src", specifier.slice(2));
    else if (specifier.startsWith(".")) base = resolve(dirname(file), specifier);
    else continue;
    targets.push(relative(process.cwd(), base).replace(/\\/g, "/"));
  }
  return targets;
}

/** True when `target` names `dir` itself or something inside it. */
function inside(target, dir) {
  return target === dir || target.startsWith(`${dir}/`);
}

export function planPrune() {
  const candidates = [];
  for (const name of readdirSync(join("src", "app", "(ar)"))) {
    if (KEEP_ROUTES.has(name) || KEEP_BUILD_INPUTS.has(name)) continue;
    candidates.push(`src/app/(ar)/${name}`);
  }
  for (const name of readdirSync(join("src", "app", "api"))) {
    if (KEEP_API.has(name)) continue;
    candidates.push(`src/app/api/${name}`);
  }
  // The English tree is a public surface; the admin panel has no English routes.
  candidates.push("src/app/en");

  // Resolve the import graph once, then drop candidates until nothing that
  // survives still imports a dropped candidate. A reference only counts when the
  // referencing file itself survives, so the English tree's imports of the Arabic
  // pages do not keep those pages alive.
  const allFiles = walk("src");
  const graph = new Map(allFiles.map((file) => [file, importsOf(file)]));
  const kept = new Map();
  const removed = new Set(candidates);
  for (;;) {
    const survivors = allFiles.filter((file) => !candidates.some((dir) => inside(file, dir) && removed.has(dir)));
    const referenced = new Map();
    for (const file of survivors) {
      for (const target of graph.get(file) ?? []) {
        for (const dir of removed) {
          if (inside(target, dir) && !referenced.has(dir)) referenced.set(dir, file);
        }
      }
    }
    if (referenced.size === 0) break;
    for (const [dir, file] of referenced) {
      removed.delete(dir);
      kept.set(dir, file);
    }
  }
  return { removed: [...removed], kept };
}

/** Directories the build type checks but the Worker never serves or runs. */
export const NOT_IN_THE_BUNDLE = ["scripts/tests"];

function main() {
  const { removed, kept } = planPrune();
  const removedPaths = removed;
  if (!dryRun) {
    for (const path of removedPaths) rmSync(path, { recursive: true, force: true });
    for (const path of NOT_IN_THE_BUNDLE) rmSync(path, { recursive: true, force: true });
  }

  // Fail loudly rather than pruning nothing: if the app router moved, this guard
  // stops the deploy instead of shipping the full bundle again.
  for (const required of [join("src", "app", "(ar)", "admin"), join("src", "app", "api", "admin")]) {
    if (!existsSync(required)) {
      throw new Error(`prune-admin-build: ${required} is missing; the app layout changed and this prune is stale`);
    }
  }

  console.log(`prune-admin-build: removed ${removedPaths.length} paths${dryRun ? " (dry run)" : ""}`);
  for (const path of removedPaths.sort()) console.log(`  - ${path}`);
  console.log(`prune-admin-build: removed from the admin build, not part of the bundle: ${NOT_IN_THE_BUNDLE.join(", ")}${dryRun ? " (dry run)" : ""}`);
  if (kept.size > 0) {
    console.log(`prune-admin-build: kept ${kept.size} public paths that surviving code imports`);
    for (const [path, file] of [...kept].sort()) console.log(`  + ${path} (imported by ${file})`);
  }
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) main();

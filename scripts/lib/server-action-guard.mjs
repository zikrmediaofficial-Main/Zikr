/**
 * A page with a server action cannot be a file.
 *
 * A Server Action is a POST to the page's own URL. Cloudflare's asset layer answers a
 * prerendered page as a static file and rejects every method except GET and HEAD, so a page
 * written out as <route>.html answers 405 before the Worker is invoked and every action bound
 * to that page is dead. Measured on production 2026-12-14: POST to /auth/forgot, /auth/reset,
 * /auth/register and /spiritual-ai returned 405 with no Worker marker, while the same POST to
 * /auth/login, which the Worker serves, returned 400 "Invalid Server Action request." from
 * Next. Readers could not reset a password, create an account, sign out or ask the companion a
 * question, and every one of those looked like a broken site rather than a broken button.
 *
 * So publishing a page as a file is only safe when nothing in its module tree can invoke a
 * server action. This module answers that question from the source tree, which is the tree the
 * build compiled: for a route, take its page and every layout above it, follow the imports, and
 * refuse if any reachable module is a 'use server' module.
 *
 * Why the import graph and not the built chunks. The chunk graph is coarser than the page:
 * measured on the live site the same day, the shared chunk carrying getWirdProgress and
 * saveWirdProgress is loaded by 67 of the 69 asset-served routes, so a chunk-level rule would
 * have refused the whole site, and it still missed /auth/forgot, whose action proxy is in no
 * chunk its html references. The import graph names the page's own components instead, and it
 * answers the same way in a build that has not run yet.
 *
 * It cannot see an action reached only through a computed dynamic import. Nothing static can.
 * Every action in this repository today is a static import. A route whose source page cannot be
 * found is refused too: not proving a page safe is not the same as proving it unsafe, and a
 * page that quietly keeps its broken actions is worse than a page that stays on the Worker.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const SERVER_DIRECTIVE =
  /^\s*(?:(?:\/\/[^\n]*\n)|(?:\/\*[\s\S]*?\*\/\s*))*['"]use server['"]/;
const STATIC_IMPORT = /\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/g;
const DYNAMIC_IMPORT = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const REQUIRE_CALL = /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const RESOLVE_SUFFIXES = [
  "",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  "/index.ts",
  "/index.tsx",
  "/index.js",
  "/index.jsx",
];

function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

export function createActionGuard(root = process.cwd()) {
  const appDir = resolve(root, "src", "app");
  const srcDir = resolve(root, "src");
  const directiveCache = new Map();
  const importCache = new Map();

  const pageFiles = walk(appDir, []).filter((file) =>
    /(?:^|[/\\])page\.(?:tsx|ts|jsx|js)$/.test(file),
  );

  function routeOf(pageFile) {
    const rel = relative(appDir, pageFile).split(sep).join("/");
    const segments = rel
      .split("/")
      .slice(0, -1)
      .filter((segment) => !(segment.startsWith("(") && segment.endsWith(")")));
    return segments.length === 0 ? "/" : `/${segments.join("/")}`;
  }

  function isServerActionModule(file) {
    if (directiveCache.has(file)) return directiveCache.get(file);
    let text = "";
    try {
      text = readFileSync(file, "utf8");
    } catch {
      directiveCache.set(file, false);
      return false;
    }
    const result = SERVER_DIRECTIVE.test(text);
    directiveCache.set(file, result);
    return result;
  }

  function resolveSpecifier(fromFile, specifier) {
    let base;
    if (specifier.startsWith("@/")) base = join(srcDir, specifier.slice(2));
    else if (specifier.startsWith(".")) base = resolve(dirname(fromFile), specifier);
    else return null;
    for (const suffix of RESOLVE_SUFFIXES) {
      const candidate = base + suffix;
      try {
        if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
      } catch {
        /* keep looking */
      }
    }
    return null;
  }

  function importsOf(file) {
    if (importCache.has(file)) return importCache.get(file);
    let text = "";
    try {
      text = readFileSync(file, "utf8");
    } catch {
      importCache.set(file, []);
      return [];
    }
    const found = new Set();
    for (const pattern of [STATIC_IMPORT, DYNAMIC_IMPORT, REQUIRE_CALL]) {
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(text)) !== null) {
        const resolved = resolveSpecifier(file, match[1]);
        if (resolved) found.add(resolved);
      }
    }
    const list = [...found];
    importCache.set(file, list);
    return list;
  }

  function layoutsAbove(pageFile) {
    const found = [];
    let dir = dirname(pageFile);
    while (dir.startsWith(appDir)) {
      for (const name of ["layout.tsx", "layout.ts", "layout.jsx", "layout.js"]) {
        const candidate = join(dir, name);
        if (existsSync(candidate)) found.push(candidate);
      }
      if (resolve(dir) === appDir) break;
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
    return found;
  }

  function pageFileFor(route) {
    const clean = route === "/" ? "" : route.replace(/^\/+|\/+$/g, "");
    const wanted = clean === "" ? [] : clean.split("/");
    for (const pageFile of pageFiles) {
      if (routeOf(pageFile) === (clean === "" ? "/" : `/${clean}`)) return pageFile;
    }
    for (const pageFile of pageFiles) {
      const segments = routeOf(pageFile).split("/").filter(Boolean);
      if (segments.length !== wanted.length) continue;
      const matches = segments.every(
        (segment, index) => segment.startsWith("[") || segment === wanted[index],
      );
      if (matches) return pageFile;
    }
    return null;
  }

  /**
   * @returns {{ publishable: boolean, reason?: string, via?: string[] }}
   */
  function check(route) {
    const pageFile = pageFileFor(route);
    if (!pageFile) {
      return { publishable: false, reason: "no source page found for this route" };
    }
    const queue = [pageFile, ...layoutsAbove(pageFile)].map((file) => ({ file, from: null }));
    const seen = new Map();
    while (queue.length > 0) {
      const { file, from } = queue.shift();
      if (seen.has(file)) continue;
      seen.set(file, from);
      if (isServerActionModule(file)) {
        const chain = [relative(root, file)];
        let cursor = from;
        while (cursor) {
          chain.push(relative(root, cursor));
          cursor = seen.get(cursor) ?? null;
        }
        return { publishable: false, reason: "reaches a 'use server' module", via: chain };
      }
      for (const next of importsOf(file)) queue.push({ file: next, from: file });
    }
    return { publishable: true };
  }

  return { check, pageFileFor, routeOf };
}

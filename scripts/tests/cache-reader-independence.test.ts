/**
 * The cache may only serve a document that does not depend on who is reading.
 *
 * worker.ts stopped refusing the cache for a request that carries a session cookie, because the
 * account state moved to the client (auth-state-provider). That is only safe while nothing on the
 * server, reachable from a cached route, reads the session. This test is what keeps that true:
 * it walks every root in the allowlist - not the one route someone happened to check - through
 * its page files and their imports, and fails naming the route and the file that broke it.
 *
 * A guard that covered one root would pass the day the next one grew a session read, which is
 * exactly the failure this class has already produced once (a page and its mirror disagreeing
 * about what the cache may serve).
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { CACHEABLE_DETAIL_ROOTS, CACHEABLE_HUBS } from "../../src/lib/worker-cache-policy.ts";

/**
 * What counts as reading the session, precisely.
 *
 * Importing a module that happens to define a session reader is not the failure - the hadith
 * service imports @/lib/supabase/server for its anon REST helper, which is reader-independent.
 * Calling a session reader is. So the check is on the call sites and on the named bindings a
 * file pulls from the session module, not on the presence of an import.
 */
const SESSION_MODULE = /from\s+["']@\/lib\/supabase\/server["']/;
const SESSION_BINDINGS = new Set(["createClient", "getNavSessionUser", "getSupabaseUser"]);
const SESSION_CALLS: ReadonlyArray<{ pattern: RegExp; what: string }> = [
  { pattern: /cookies\s*\(\s*\)/, what: "cookies()" },
  { pattern: /from\s+["']next\/headers["']/, what: "next/headers" },
  { pattern: /getNavSessionUser\s*\(/, what: "getNavSessionUser()" },
  { pattern: /getSupabaseUser\s*\(/, what: "getSupabaseUser()" },
  { pattern: /auth\.getSession\s*\(/, what: "auth.getSession()" },
  { pattern: /auth\.getUser\s*\(/, what: "auth.getUser()" },
];

function sessionBindingsIn(source: string): string[] {
  const named: string[] = [];
  for (const match of source.matchAll(/import\s*\{([^}]+)\}\s*from\s*["']@\/lib\/supabase\/server["']/g)) {
    for (const raw of (match[1] ?? "").split(",")) {
      const name = raw.trim().split(/\s+as\s+/)[0]?.trim();
      if (name && SESSION_BINDINGS.has(name)) named.push(name);
    }
  }
  return named;
}

const APP_DIRS = ["src/app", "src/app/(ar)", "src/app/en"];
const EXTS = ["", ".tsx", ".ts", "/index.tsx", "/index.ts"];

function resolveImport(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith(".")) base = resolve(dirname(from), spec);
  else if (spec.startsWith("@/")) base = resolve("src", spec.slice(2));
  else return null;
  for (const ext of EXTS) {
    const candidate = base + ext;
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

function filesUnder(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) filesUnder(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

/** Every server file reachable from a route's own files, plus the layouts it renders inside. */
function reachable(routeDir: string): string[] {
  const roots = [...filesUnder(routeDir), "src/app/layout.tsx", "src/app/(ar)/layout.tsx", "src/app/en/layout.tsx"]
    .filter((path) => existsSync(path));
  const seen = new Set<string>();
  const queue = [...roots];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(/from\s+["']([^"']+)["']/g)) {
      const next = resolveImport(file, match[1] ?? "");
      if (next && !seen.has(next)) queue.push(next);
    }
  }
  return [...seen];
}

function routeDirs(pathname: string): string[] {
  const segment = pathname.replace(/^\/|\/$/g, "");
  const first = segment.split("/")[0] ?? "";
  const dirs: string[] = [];
  for (const appDir of APP_DIRS) {
    dirs.push(join(appDir, first));
    if (segment.includes("/")) dirs.push(join(appDir, segment));
  }
  return dirs.filter((dir) => existsSync(dir));
}

const roots = [
  ...CACHEABLE_HUBS.map((hub) => ({ path: hub, kind: "hub" })),
  ...CACHEABLE_DETAIL_ROOTS.map((entry) => ({ path: entry.root, kind: "detail root" })),
];
assert.ok(roots.length >= 20, `expected the allowlist to carry its roots, read ${roots.length}`);

/**
 * The baseline is the list of session reads that already exist on a cached path, with the reason
 * each one is there. It fails in both directions: a new read on a cached route is a red, and a
 * baselined entry that has gone is a red too, so the file cannot rot into a list of excuses for
 * code nobody runs any more. Shrinking it is the work; the relaxation in worker.ts waits for it.
 */
const BASELINE = JSON.parse(readFileSync("scripts/tests/cache-reader-baseline.json", "utf8")) as Record<string, string>;

const found = new Map<string, string>();
let checkedFiles = 0;
for (const { path, kind } of roots) {
  const dirs = routeDirs(path);
  if (dirs.length === 0) {
    found.set(`${path} (${kind})`, "no app directory found, so this root is not covered by the guard");
    continue;
  }
  for (const dir of dirs) {
    for (const file of reachable(dir)) {
      checkedFiles += 1;
      const source = readFileSync(file, "utf8");
      // A client component never runs on the server, and a "use server" module is a set of
      // actions reached by POST rather than part of the GET document. Neither can make the
      // cached copy depend on the reader.
      if (/^\s*["']use (client|server)["']/m.test(source.split("\n").slice(0, 3).join("\n"))) continue;
      const relative = file.replace(/^.*?(?=src\/)/, "");
      const hit = SESSION_CALLS.find((entry) => entry.pattern.test(source));
      if (hit) {
        if (!found.has(relative)) found.set(relative, `uses ${hit.what} (reachable from ${path})`);
        continue;
      }
      const bound = sessionBindingsIn(source);
      if (bound.length > 0 && !found.has(relative)) {
        found.set(relative, `imports ${bound.join(", ")} from @/lib/supabase/server (reachable from ${path})`);
      }
    }
  }
}

const newReads = [...found.entries()].filter(([file]) => !(file in BASELINE));
const stale = Object.keys(BASELINE).filter((file) => !found.has(file));
assert.deepEqual(
  newReads,
  [],
  `these files now read the session on a cached path and are not in the baseline. Either stop reading it there, or add the file to scripts/tests/cache-reader-baseline.json with the reason it is safe:\n${newReads.map(([file, what]) => `  ${file}: ${what}`).join("\n")}`,
);
assert.deepEqual(
  stale,
  [],
  `these baselined session reads are gone, so the baseline is out of date. Remove them from scripts/tests/cache-reader-baseline.json so the list keeps meaning something:\n${stale.map((file) => `  ${file}`).join("\n")}`,
);

console.log(
  `cache reader independence: ${roots.length} roots, ${checkedFiles} files read, ${Object.keys(BASELINE).length} baselined session reads, none new`,
);

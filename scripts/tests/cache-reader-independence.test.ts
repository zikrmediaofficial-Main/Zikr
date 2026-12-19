/**
 * The cache may only serve a document that does not depend on who is reading.
 *
 * worker.ts stopped refusing the cache for a request that carries a session cookie, because the
 * account state moved to the client (auth-state-provider). That is only safe while nothing on the
 * server, reachable from a cached route, reads the session. This test is what keeps that true:
 * it walks every page the allowlist admits - not the one route someone happened to check -
 * through its page files, the layouts it renders inside, and their imports, and fails naming the
 * route and the file that broke it.
 *
 * It walks PAGES, not directories named after the route. The first version resolved a root to the
 * directory sharing its first segment, which was right for /hadith and wrong for "/" (no segment,
 * so it resolved to src/app itself and swept every sibling route, including the eleven POST
 * handlers under src/app/api) and for every /en/... root ("en" is src/app/en). That guard was
 * asserting things about the app's API surface while claiming to assert them about a page, and it
 * made adding a hub root to the cache look like a session leak. The policy's own answer -
 * cacheablePublicPath - decides which pages are walked, so the walk and the cache cannot disagree
 * about what is cached.
 *
 * A guard that covered one root would pass the day the next one grew a session read, which is
 * exactly the failure this class has already produced once (a page and its mirror disagreeing
 * about what the cache may serve).
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { CACHEABLE_DETAIL_ROOTS, CACHEABLE_HUBS, cacheablePublicPath } from "../../src/lib/worker-cache-policy";

/**
 * What counts as reading the session, precisely.
 *
 * Importing a module that happens to define a session reader is not the failure - the hadith
 * service imports @/lib/supabase/server for its anon REST helper, which is reader-independent.
 * Calling a session reader is. So the check is on the call sites and on the named bindings a
 * file pulls from the session module, not on the presence of an import.
 */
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

function allPageFiles(dir = "src/app", out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) allPageFiles(full, out);
    else if (/^page\.(tsx|ts)$/.test(entry.name)) out.push(full);
  }
  return out;
}

/**
 * The URL a page file answers, with dynamic segments standing in as samples so the policy can
 * answer for them. A route group ("(ar)") adds no segment, which is why "/" is
 * src/app/(ar)/page.tsx and not src/app/page.tsx.
 */
function urlOf(pageFile: string): string {
  const segments = pageFile
    .replace(/^src\/app/, "")
    .replace(/\/page\.(tsx|ts)$/, "")
    .split("/")
    .filter(Boolean)
    .filter((segment) => !(segment.startsWith("(") && segment.endsWith(")")));
  return (
    "/" +
    segments
      .map((segment) => segment.replace(/^\[\.\.\..+\]$/, "a/b").replace(/^\[.+\]$/, "sample"))
      .join("/")
  );
}

/** The special files Next renders for a route, on top of the page itself. */
const ROUTE_FILES = ["layout.tsx", "template.tsx", "loading.tsx", "error.tsx", "not-found.tsx", "default.tsx"];

/** Everything the page renders from: itself, the layouts and specials above it, its own dir's. */
function renderedWith(pageFile: string): string[] {
  const files = [pageFile];
  const dirs: string[] = ["src/app"];
  const segments = pageFile.split("/").slice(2, -1);
  let current = "src/app";
  for (const segment of segments) {
    current = join(current, segment);
    dirs.push(current);
  }
  // The route group the page lives in also contributes a layout, and it is not on the path above.
  for (const entry of readdirSync("src/app", { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name.startsWith("(") && pageFile.startsWith(`src/app/${entry.name}/`)) {
      dirs.push(join("src/app", entry.name));
    }
  }
  for (const dir of dirs) {
    for (const name of ROUTE_FILES) {
      const candidate = join(dir, name);
      if (existsSync(candidate)) files.push(candidate);
    }
  }
  return [...new Set(files)];
}

function reachable(startFiles: string[]): string[] {
  const seen = new Set<string>();
  const queue = [...startFiles.filter((path) => existsSync(path))];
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

const pageFiles = allPageFiles();
const admitted = pageFiles.filter((pageFile) => cacheablePublicPath(urlOf(pageFile)));
assert.ok(admitted.length >= 20, `expected the policy to admit pages, read ${admitted.length}`);

/**
 * The walk must cover the allowlist, or a root could enter the cache with nothing checking what
 * it renders. A hub with no page, and a detail root with no page under it, are both reds here.
 */
const admittedUrls = new Set(admitted.map(urlOf));
const uncoveredHubs = CACHEABLE_HUBS.filter((hub) => !admittedUrls.has(hub));
assert.deepEqual(
  uncoveredHubs,
  [],
  `these hub roots are in the cache allowlist but no page file answers them, so nothing here checks what they render:\n${uncoveredHubs.join("\n")}`,
);
const uncoveredDetailRoots = CACHEABLE_DETAIL_ROOTS.map((entry) => entry.root).filter(
  (root) => !pageFiles.some((pageFile) => pageFile.includes(`/${root.replace(/^\/|\/$/g, "")}/`)),
);
assert.deepEqual(
  uncoveredDetailRoots,
  [],
  `these detail roots are in the cache allowlist but no page file lives under them:\n${uncoveredDetailRoots.join("\n")}`,
);

/**
 * The baseline is the list of session reads that already exist on a cached path, with the reason
 * each one is there. It fails in both directions: a new read on a cached route is a red, and a
 * baselined entry that has gone is a red too, so the file cannot rot into a list of excuses for
 * code nobody runs any more. Shrinking it is the work; the relaxation in worker.ts waits for it.
 */
const BASELINE = JSON.parse(readFileSync("scripts/tests/cache-reader-baseline.json", "utf8")) as Record<string, string>;

const found = new Map<string, string>();
let checkedFiles = 0;
for (const pageFile of admitted) {
  const route = urlOf(pageFile);
  for (const file of reachable(renderedWith(pageFile))) {
    checkedFiles += 1;
    const source = readFileSync(file, "utf8");
    // A client component never runs on the server, and a "use server" module is a set of actions
    // reached by POST rather than part of the GET document. Neither can make the cached copy
    // depend on the reader.
    if (/^\s*["']use (client|server)["']/m.test(source.split("\n").slice(0, 3).join("\n"))) continue;
    const relative = file.replace(/^.*?(?=src\/)/, "");
    const hit = SESSION_CALLS.find((entry) => entry.pattern.test(source));
    if (hit) {
      if (!found.has(relative)) found.set(relative, `uses ${hit.what} (reachable from ${route})`);
      continue;
    }
    const bound = sessionBindingsIn(source);
    if (bound.length > 0 && !found.has(relative)) {
      found.set(relative, `imports ${bound.join(", ")} from @/lib/supabase/server (reachable from ${route})`);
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
  `cache reader independence: ${admitted.length} admitted pages, ${checkedFiles} files read, ${Object.keys(BASELINE).length} baselined session reads, none new`,
);

#!/usr/bin/env node
/**
 * The resource gate. Blocking, not advisory.
 *
 * The user's rule, as he set it: nothing ships that burns the free tier, free alternatives are
 * found where they exist, and the development stays current and organised. Four of those are
 * measurable on a pull request and two are not, and this file is honest about which is which:
 *
 *   code    unbounded reads, polling under the floor, write-per-row loops, a prefetch beyond
 *           the viewport, and a timer with no visibility gate, in the diff. Real: it reads the
 *           code that is being added. No estimate involved.
 *   route   a new page or route handler must declare its cache policy and its per-view cost
 *           (requests and bytes), and the cost has to fit the budget. Real for the declaration
 *           and the budget; the measured comparison against the declaration runs in
 *           scripts/resource-usage.mjs, because a per-pull-request measurement would be an
 *           invented number.
 *   deps    the weight of every dependency the pull request adds, read from the npm registry's
 *           own unpackedSize, plus the count of them. Real: it is the registry's number.
 *   bundle  handler bytes and worker startup time against a recorded baseline. Real, but it
 *           needs a build, so it runs where a build exists (startup-lab, deploy) rather than in
 *           the source gate, which does not build the app.
 *   usage   Supabase row and byte volume, Cloudflare requests, Cloudinary storage and
 *           bandwidth. Real, from the providers' own counters, but NOT per pull request:
 *           one pull request does not move a daily volume, and a per-PR figure for it would be
 *           an invented number. scripts/resource-usage.mjs runs it daily instead.
 *
 * A violation exits 1 and the job goes red. There is no warn-only mode: on 2026-12-10 a size
 * that nobody was watching took the site down, which is what a rule with no teeth looks like.
 *
 * Escape hatch, deliberately visible: `// resource-gate: bounded <reason>` on the line (or on
 * the line above) exempts one finding. It has to name the bound, because an exemption without
 * a bound is the rule being deleted quietly.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const BUDGET = JSON.parse(readFileSync(new URL("./resource-budget.json", import.meta.url), "utf8"));

/**
 * The rules in this file are code rules: an unbounded select, a timer, a prefetch prop, a route's
 * cache policy. A markdown file cannot break any of them, and the document that explains them has
 * to quote the patterns it forbids in order to explain them.
 *
 * On 2026-12-13 this gate's first act on its own pull request was to fail on
 * docs/RESOURCE_RULES.md, because rule 6b's prose contains `router.prefetch(`. A guard that cannot
 * tell prose from code flags its own instructions, so the diff is read for source files only.
 * The allowlist is explicit rather than a skip list: a new documentation format cannot silently
 * rejoin the scan.
 */
const SOURCE_FILE = /\.(?:ts|tsx|js|jsx|mjs|cjs)$/;

const SKIP = [
  /(^|\/)scripts\/tests\//,
  /\.test\.[cm]?[jt]s$/,
  /\.spec\.[cm]?[jt]s$/,
  /(^|\/)__tests__\//,
  /(^|\/)supabase\/migrations\//,
  /^\.github\//,
];

const WRITE_CALL = /\.(insert|upsert|update|delete)\s*\(/;
/**
 * The same call shape on something that is not a database. `.delete(` is a Map, a Set, a cache
 * and a DOM node as well as a table, so the receiver decides whether this is a database write:
 * a PostgREST chain (`.from(...)`) or a client we can name. Without this, a Map delete inside a
 * loop is reported as a database write and the only way past it is to add the batched escape
 * comment to code that never touches the database, which is how a rule stops meaning anything.
 */
const DB_WRITE = /(?:\bfrom\s*\(|\b(?:supabase|supabaseAdmin|db|client|pool|tx|knex|prisma|sql|conn)\s*\.)/;
/** A page or a route handler: the surfaces that cost an invocation per view. */
const ROUTE_FILE = /^src\/app\/.*\/(page|route)\.(ts|tsx|js|jsx)$/;
/** A declared cache policy: ISR, a forced static render, a Cache-Control header, or the marker. */
const CACHE_DECL =
  /export\s+const\s+(revalidate\s*=\s*\d+|dynamic\s*=\s*["'](?:force-static|force-dynamic|error)["'])|cache-control|resource-gate:\s*cache\b/i;
/** A declared per-view cost: `// resource-gate: cost requests=2 bytes=48000`. */
const COST_DECL = /resource-gate:\s*cost\s+requests=(\d+)\s+bytes=(\d+)/i;
/**
 * A route the build renders to a file. `export const dynamic = "force-static"` means the document
 * exists before the first visitor arrives, so a view costs no Worker invocation: the requests a
 * browser makes for it are asset fetches, which the zone counts as free and unlimited, and the
 * bytes are fixed at build time. The invocation ceiling in BUDGET.route is about crawlers turning
 * URLs into invocations, so it does not describe this route. Read from the route's own export
 * rather than from a comment somebody maintains by hand.
 */
const ASSET_LAYER = /export\s+const\s+dynamic\s*=\s*["']force-static["']/;
/**
 * The documented escape hatch for a route finding: `// resource-gate: bounded <why>`. The reason
 * is required and has to be a sentence, because an exemption without a bound is the rule being
 * deleted quietly. This is the second half of the hatch described at the top of the file; until
 * 2026-12-13 the route findings never read it, so the hatch was documented and unreachable.
 */
const ROUTE_EXEMPT = /resource-gate:[ \t]*(?:bounded|batched|allowed)[ \t]+(\S[^\n]{11,})/i;
/** A prefetch beyond what is on screen. */
const PREFETCH =
  /(?:<Link[^>]*\sprefetch(?=[\s>])|<Link[^>]*\sprefetch=\{(?!false\})[^}]*\}|router\.prefetch\s*\()/;
/** A visibility gate around a timer. */
const VISIBILITY = /document\.(?:visibilityState|hidden)|visibilitychange|useDocumentVisibility|resource-gate:\s*visible\b/i;
const BOUND = /\.(limit|range|single|maybeSingle|csv|in)\s*\(|count:\s*["']exact["']|head:\s*true|\.eq\(\s*["']id["']/;
const EXEMPT = /resource-gate:\s*(bounded|batched|allowed)\b/i;
/** A whole-line comment, in the three shapes this repository writes: //, /* and a leading *. */
const COMMENT_LINE = /^\s*(?:\/\/|\/\*|\*)/;

function git(args, cwd, options = {}) {
  return execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...options });
}

/** Added lines from the diff against `base`, as {file, line, text}. */
export function addedLines(cwd, base) {
  const headSha = git(["rev-parse", "HEAD"], cwd).trim();
  let range = `${base}...HEAD`;
  let baseSha = "";
  let note = "";
  try {
    baseSha = git(["rev-parse", "--verify", base], cwd).trim();
  } catch {
    baseSha = "";
  }
  if (!baseSha) {
    range = "HEAD~1..HEAD";
    note = `base ${base} does not resolve; using HEAD~1`;
  } else if (baseSha === headSha) {
    // A push to main hands this gate origin/main, and by the time the job runs the checkout has
    // already moved that ref to the pushed commit. The range would be empty, and an empty range
    // reports exactly what a clean scan reports: "no finding". The push means "the commit before
    // this one", so that is what gets read.
    range = "HEAD~1..HEAD";
    note = `base ${base} is HEAD; using HEAD~1`;
  }
  // The gate reads added lines in source files and nothing else, so the diff is asked for those
  // paths only. Asking for the whole diff is what broke this on the offline snapshot branch: its
  // content JSON makes the diff 194 MB, the 64 MB buffer dies with ENOBUFS, and the old code then
  // fell back to a diff against git's empty tree - the whole repository - which died the same way.
  // A gate that cannot read its own input must say so rather than report what a failed read looks
  // like, which is "no finding".
  const readDiff = (revision) => {
    const names = git(["diff", "--name-only", "--diff-filter=ACMR", revision], cwd, { stdio: ["ignore", "pipe", "pipe"] })
      .split("\n")
      .filter(Boolean)
      .filter((file) => SOURCE_FILE.test(file) && !SKIP.some((re) => re.test(file)));
    if (!names.length) return "";
    return git(["diff", "--unified=0", "--no-color", revision, "--", ...names], cwd);
  };
  let diff;
  try {
    diff = readDiff(range);
  } catch (error) {
    // A three-dot range needs a merge base, and a shallow checkout of a long-lived branch may not
    // have one: automation/offline-content-snapshot is merged with main by its own workflow, so its
    // tip is a merge commit whose parents are outside a depth-1 clone. A two-dot diff needs no
    // merge base and the path filter above keeps it small, so that is the fallback.
    try {
      diff = readDiff(`${base}..HEAD`);
      note = `${note ? note + "; " : ""}no merge base for ${base}...HEAD; read ${base}..HEAD`;
    } catch {
      throw new Error(
        `resource gate cannot read a diff against ${base}: neither ${base}...HEAD nor ${base}..HEAD could be produced (${error.message}). ` +
          "Refusing to scan the whole tree, which is what this used to do and what made a shallow checkout fail with ENOBUFS.",
      );
    }
  }
  const out = [];
  let file = null;
  let lineNo = 0;
  for (const raw of diff.split("\n")) {
    if (raw.startsWith("+++ b/")) {
      file = raw.slice(6);
      continue;
    }
    if (raw.startsWith("--- ")) continue;
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (hunk) {
      lineNo = Number(hunk[1]);
      continue;
    }
    if (file === null) continue;
    if (raw.startsWith("+")) {
      out.push({ file, line: lineNo, text: raw.slice(1) });
      lineNo += 1;
    } else if (!raw.startsWith("-") && !raw.startsWith("\\")) {
      lineNo += 1;
    }
  }
  const added = out.filter((l) => SOURCE_FILE.test(l.file) && !SKIP.some((re) => re.test(l.file)));
  const files = new Set(added.map((l) => l.file));
  console.log(
    `resource-gate: base ${base}${baseSha ? " (" + baseSha.slice(0, 8) + ")" : ""} -> HEAD (${headSha.slice(0, 8)}): ${added.length} added line(s) in ${files.size} file(s)${note ? " | " + note : ""}`,
  );
  return added;
}

/** The block of source a finding sits in: the file, from the line, a little forward and back. */
function context(cwd, file, line, forward = 18, back = 6) {
  const path = `${cwd}/${file}`;
  if (!existsSync(path)) return { forward: [], back: [] };
  const lines = readFileSync(path, "utf8").split("\n");
  return {
    forward: lines.slice(line - 1, line - 1 + forward),
    back: lines.slice(Math.max(0, line - 1 - back), line),
  };
}

/**
 * What a rule may read: the code on a line, with string and template literals blanked out.
 *
 * On 2026-12-14 this gate failed its own patch. The line that reports how many added lines use
 * the `.from()/.select()` builder is itself a string containing that text, so the unbounded-read
 * rule read the gate's own explanation of itself as an unbounded read. A rule that matches prose
 * is matching the wrong thing; the fix belongs in what the rules read, not in an exemption for
 * this file, which would be the first entry on a list that only grows.
 */
export function codeOnly(text) {
  let out = "";
  let quote = null;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === "\\") {
        i += 1;
        continue;
      }
      if (ch === quote) {
        quote = null;
        out += ch;
      }
      continue;
    }
    if (ch === "\"" || ch === "'" || ch === "`") {
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === "/" && text[i + 1] === "/") break;
    out += ch;
  }
  return out;
}

/**
 * The three code rules, over added lines only. Existing surfaces are fixed as they are touched,
 * not all at once: a gate that fails on code the author never edited is a gate people disable.
 */
export function codeFindings(cwd, added) {
  const findings = [];
  const floorMs = BUDGET.database.pollFloorSeconds * 1000;
  for (const l of added) {
    // A comment is not code, and the file that documents a rule has to be able to quote it. The
    // second half of the same lesson as the markdown scan: this gate's own explanation of rule 6b
    // names `router.prefetch` in a comment, and the first run of the source-only reader flagged
    // that comment. Commented-out code is not executed, so nothing is lost by skipping these
    // lines; the exemption marker is read from the surrounding block, not from this line.
    if (COMMENT_LINE.test(l.text)) continue;
    const text = codeOnly(l.text);
    const ctx = context(cwd, l.file, l.line);
    // The exemption marker is a comment, so it is read from the raw text; the rules read the
    // same text with its strings and comments blanked out.
    const raw = [...ctx.back, ...ctx.forward].join("\n");
    if (EXEMPT.test(raw)) continue;
    const self = codeOnly(raw);

    // Rule 5a: an unbounded read. PostgREST answers a select with no bound with up to 1000
    // rows, and every call site that forgets one is a full page per request.
    if (/\.select\s*\(/.test(text) && /\.from\s*\(/.test(self)) {
      const chain = ctx.forward.slice(0, 14).join("\n");
      if (!BOUND.test(chain)) {
        findings.push({
          rule: "database/unbounded-read",
          file: l.file,
          line: l.line,
          detail: "select with no .limit/.range/.single/.eq on a key: add the bound, or `// resource-gate: bounded <reason>`",
        });
      }
    }

    // Rule 5b: polling under the floor. A poll interval multiplies by every open client.
    const interval = /setInterval\s*\([^,]*,\s*([0-9_]+)\s*\)/.exec(text);
    if (interval) {
      const ms = Number(interval[1].replace(/_/g, ""));
      if (Number.isFinite(ms) && ms > 0 && ms < floorMs) {
        findings.push({
          rule: "database/poll-floor",
          file: l.file,
          line: l.line,
          detail: `setInterval ${ms} ms is under the ${floorMs} ms floor`,
        });
      }
    }

    // Rule 5c: a write inside a loop. One statement per row is the shape that turns a batch of
    // 200 into 200 round trips and 200 rows of write volume.
    if (WRITE_CALL.test(text) && DB_WRITE.test(text)) {
      const back = ctx.back.join("\n");
      if (/(^|\n)\s*(for\s*\(|for\s+await\s*\(|while\s*\(|\.forEach\s*\()/.test(back)) {
        findings.push({
          rule: "database/write-in-loop",
          file: l.file,
          line: l.line,
          detail: "a write inside a loop: batch it into one statement, or `// resource-gate: batched <reason>`",
        });
      }
    }

    // Rule: a prefetch beyond what is on screen. Next prefetches what is in the viewport on its
    // own; an explicit prefetch pulls routes the reader may never reach, and each one is an
    // invocation on a Worker that is billed per request.
    if (PREFETCH.test(text)) {
      findings.push({
        rule: "client/prefetch-beyond-viewport",
        file: l.file,
        line: l.line,
        detail:
          "explicit prefetch: keep Next's in-viewport default, or pass prefetch={false}, or `// resource-gate: visible <why this is on screen>`",
      });
    }

    // Rule: a timer with no visibility gate. A tab nobody is looking at should not be polling;
    // the admin panel's own polls were 4.1% of a 128,000-invocation day while nobody was there.
    if (/setInterval\s*\(/.test(text)) {
      const near = self;
      if (!VISIBILITY.test(near)) {
        findings.push({
          rule: "client/poll-not-visibility-gated",
          file: l.file,
          line: l.line,
          detail:
            "setInterval with no visibility gate: skip the tick when document.hidden, or `// resource-gate: visible <why it must run in the background>`",
        });
      }
    }
  }
  return findings;
}

/**
 * A new page or route handler has to say out loud what it costs, because the alternative is
 * finding out at the end of the day when the allowance is gone. Two declarations are required
 * on a file this pull request adds, and both are read from the file, not from the diff:
 *
 *   export const revalidate = 3600;                    (or force-static, or a Cache-Control)
 *   // resource-gate: cost requests=2 bytes=48000
 *
 * The numbers are checked against the budget here. They are checked against the provider's own
 * counters by scripts/resource-usage.mjs, which is the only place a measured number exists.
 */
export function routeFindings(cwd, added, base) {
  const seen = new Set();
  const findings = [];
  for (const l of added) {
    if (!ROUTE_FILE.test(l.file) || seen.has(l.file)) continue;
    seen.add(l.file);
    // Only files this pull request adds. Existing surfaces are fixed as they are touched.
    try {
      // Quiet on purpose: "not a valid object name" is the expected answer for a new file, and
      // printing it for every added route would bury the findings that matter.
      execFileSync("git", ["cat-file", "-e", `${base}:${l.file}`], {
        cwd,
        stdio: ["ignore", "ignore", "ignore"],
      });
      continue;
    } catch {
      /* not in the base: this pull request adds it */
    }
    const path = `${cwd}/${l.file}`;
    if (!existsSync(path)) continue;
    const body = readFileSync(path, "utf8");
    findings.push(...routeDeclarationFindings(l.file, body));
    if (ASSET_LAYER.test(body)) {
      const cost = COST_DECL.exec(body);
      // Visible rather than silent: the cost is recorded, and the gate says out loud that it is
      // asset-layer traffic it did not count against the invocation ceiling.
      console.log(
        "route/cost-asset-layer: " + l.file + (cost ? ` declares requests=${cost[1]} bytes=${cost[2]}` : "") +
          '; export const dynamic = "force-static" is rendered at build time, so a view is asset-layer traffic and no Worker invocation',
      );
    }
  }
  return findings;
}

/** The declaration checks themselves, on a file body. Pure, so the tests can drive it. */
export function routeDeclarationFindings(file, body) {
  const findings = [];
  {
    if (!CACHE_DECL.test(body)) {
      findings.push({
        rule: "route/undeclared-cache",
        file: file,
        line: 1,
        detail:
          "new route with no cache policy: add `export const revalidate = <seconds>`, a Cache-Control header, or `// resource-gate: cache <policy> <why>`",
      });
    }
    const cost = COST_DECL.exec(body);
    if (!cost) {
      findings.push({
        rule: "route/undeclared-cost",
        file: file,
        line: 1,
        detail:
          "new route with no declared cost: add `// resource-gate: cost requests=<n> bytes=<n>`, the number a single view spends",
      });
      return findings;
    }
    const requests = Number(cost[1]);
    const bytes = Number(cost[2]);
    const budget = BUDGET.route;
    // A pre-rendered route is asset-layer traffic, and an exempted route has said in writing what
    // bounds it. Neither is measured against the invocation ceiling; the declaration itself is
    // still required above, so the number stays in the file and in the diff.
    const assetLayer = ASSET_LAYER.test(body);
    const exempt = ROUTE_EXEMPT.test(body);
    if (!assetLayer && !exempt && requests > budget.maxRequestsPerView) {
      findings.push({
        rule: "route/cost-over-budget",
        file: file,
        line: 1,
        detail: `declares ${requests} requests per view, ceiling ${budget.maxRequestsPerView}`,
      });
    }
    if (!assetLayer && !exempt && bytes > budget.maxBytesPerView) {
      findings.push({
        rule: "route/cost-over-budget",
        file: file,
        line: 1,
        detail: `declares ${bytes} bytes per view, ceiling ${budget.maxBytesPerView}`,
      });
    }
  }
  return findings;
}

/** package.json dependencies added between `base` and HEAD, with the registry's own weights. */
export function addedDependencies(cwd, base) {
  const read = (ref) => {
    try {
      return JSON.parse(git(["show", `${ref}:package.json`], cwd));
    } catch {
      return {};
    }
  };
  const before = read(base);
  const after = JSON.parse(readFileSync(`${cwd}/package.json`, "utf8"));
  const flat = (pkg) => ({ ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) });
  const b = flat(before);
  const a = flat(after);
  const runtime = (pkg) => pkg.dependencies ?? {};
  const beforeRuntime = runtime(before);
  const afterRuntime = runtime(after);
  return Object.keys(a)
    .filter((name) => !(name in b))
    .map((name) => ({
      name,
      range: a[name],
      // A devDependency is installed in CI and erased at build: never installed in production
      // and never bundled. It is counted toward the count ceiling, which is the install cost,
      // and it is not weighed against the weight ceiling, which is the shipping cost.
      dev: !(name in afterRuntime) && !(name in beforeRuntime),
    }));
}

export async function registryWeight({ name, range, dev }) {
  const res = await fetch(`https://registry.npmjs.org/${name.replace("/", "%2f")}`, {
    headers: { accept: "application/vnd.npm.install-v1+json" },
  });
  // `dev` is carried through every return, including the failures. It was dropped here once:
  // addedDependencies set it, the weight rule read it, and this function rebuilt the row without
  // it, so a type-only package was weighed as if it shipped while the test that watched the flag
  // watched it where it was set and not where it was read.
  if (!res.ok) return { name: name, range: range.range, dev: Boolean(dev), error: `registry ${res.status}` };
  const meta = await res.json();
  const versions = meta.versions ?? {};
  const exact = String(range.range).replace(/^[~^=]/, "");
  const pick = versions[exact] ?? versions[meta["dist-tags"]?.latest] ?? null;
  if (!pick) return { name: name, range: range.range, dev: Boolean(dev), error: "no version resolved" };
  return {
    name: name,
    range: range.range,
    dev: Boolean(dev),
    version: pick.version,
    unpackedKb: Math.round((pick.dist?.unpackedSize ?? 0) / 1024),
    directDeps: Object.keys(pick.dependencies ?? {}).length,
  };
}

/**
 * A package over the weight ceiling may be recorded in `scripts/resource-budget.json` with the
 * reason it is over and the scope it is allowed in, because the rule's own reason asks for exactly
 * that: a package this size needs a written reason at the pull request. A reason and nothing else
 * would be the rule deleted quietly, so the scope is checked rather than trusted.
 *
 * `client-only` means every import of the package has a "use client" module between it and the app
 * router. The gate fails when an import of the package appears in a server component, a route
 * handler, or anywhere a server entry can reach, so the exception is a permission with a guard
 * attached and not a silence. This reads the whole tree, not the diff: a library that must not
 * reach the server is worth a rule that keeps proving it has not.
 */
const USE_CLIENT = /^(?:\s*\/\/[^\n]*\n|\s*\/\*[\s\S]*?\*\/\n|\s*\n)*\s*["']use client["'];?/;
const IMPORT_SPEC =
  /(?:\bfrom\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)|\brequire\s*\(\s*["']([^"']+)["']\s*\)|\bimport\s*["']([^"']+)["'])/g;
const APP_ROUTE = /(^|\/)src\/app\/(?:.+\/)?route\.(?:ts|tsx|js|jsx)$/;
const MIDDLEWARE = /(^|\/)(?:src\/)?middleware\.(?:ts|tsx|js|jsx)$/;

function sourceTree(root) {
  const files = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      const p = join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (SOURCE_FILE.test(entry.name)) files.push(p);
    }
  };
  walk(join(root, "src"));
  for (const m of [join(root, "middleware.ts"), join(root, "src/middleware.ts")]) {
    if (existsSync(m)) files.push(m);
  }
  return files;
}

function resolveSpec(spec, from, root) {
  let base;
  if (spec.startsWith(".")) base = join(dirname(from), spec);
  else if (spec.startsWith("@/")) base = join(root, "src", spec.slice(2));
  else return null;
  for (const ext of ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", "/index.ts", "/index.tsx", "/index.js"]) {
    const candidate = base + ext;
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** Every import in the tree, both ways, for the packages an exception names. */
function importGraph(root) {
  const files = sourceTree(root);
  const source = new Map();
  const importers = new Map();
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    source.set(file, text);
    for (const m of text.matchAll(IMPORT_SPEC)) {
      const spec = m[1] ?? m[2] ?? m[3] ?? m[4];
      if (!spec) continue;
      const target = resolveSpec(spec, file, root);
      if (!target) continue;
      if (!importers.has(target)) importers.set(target, new Set());
      importers.get(target).add(file);
    }
  }
  const importsOf = (name) => {
    const hits = [];
    for (const [file, text] of source) {
      text.split("\n").forEach((line, i) => {
        if (!/(?:from|import|require)\b/.test(line)) return;
        for (const m of line.matchAll(IMPORT_SPEC)) {
          const spec = m[1] ?? m[2] ?? m[3] ?? m[4];
          if (spec === name || (spec && spec.startsWith(name + "/"))) hits.push({ file, line: i + 1, spec });
        }
      });
    }
    return hits;
  };
  return { source, importers, importsOf };
}

/** A module the app router loads on the server, or one that is not a client module at all. */
function serverEntry(file, text, root) {
  if (APP_ROUTE.test(file) || MIDDLEWARE.test(file)) return true;
  const rel = relative(root, file);
  if (!rel.startsWith("src/app/")) return false;
  return !USE_CLIENT.test(text);
}

export function dependencyScopeFindings(root) {
  const exceptions = BUDGET.dependency.exceptions ?? [];
  const findings = [];
  if (exceptions.length === 0) return findings;
  const graph = importGraph(root);
  for (const ex of exceptions) {
    if (!ex.name) {
      findings.push({ rule: "dependency/exception", detail: "an exception with no package name" });
      continue;
    }
    if (!ex.why || String(ex.why).trim().length < 40) {
      findings.push({
        rule: "dependency/exception",
        detail: `${ex.name}: an exception needs its reason written out, not a word`,
      });
    }
    if ((ex.scope ?? "client-only") !== "client-only") {
      findings.push({
        rule: "dependency/exception",
        detail: `${ex.name}: scope "${ex.scope}" is not one this gate can check`,
      });
      continue;
    }
    const hits = graph.importsOf(ex.name);
    if (hits.length === 0) {
      console.log(`resource-gate deps: ${ex.name} is excepted and imported nowhere`);
      continue;
    }
    console.log(`resource-gate deps: ${ex.name} imported by ${hits.length} module(s), checking the client boundary`);
    const reported = new Set();
    for (const hit of hits) {
      const text = graph.source.get(hit.file) ?? "";
      // A client module is the boundary: what it imports runs in the client bundle.
      if (USE_CLIENT.test(text)) continue;
      const seen = new Set([hit.file]);
      const queue = [...(graph.importers.get(hit.file) ?? [])];
      let reached = serverEntry(hit.file, text, root) ? hit.file : null;
      while (!reached && queue.length) {
        const file = queue.shift();
        if (seen.has(file)) continue;
        seen.add(file);
        const up = graph.source.get(file) ?? "";
        if (serverEntry(file, up, root)) {
          reached = file;
          break;
        }
        if (USE_CLIENT.test(up)) continue;
        for (const next of graph.importers.get(file) ?? []) if (!seen.has(next)) queue.push(next);
      }
      if (reached && !reported.has(hit.file)) {
        reported.add(hit.file);
        findings.push({
          rule: "dependency/server-reachable",
          file: relative(root, hit.file),
          line: hit.line,
          detail: `${ex.name} is allowed only behind a "use client" boundary, and ${relative(root, reached)} reaches this import on the server`,
        });
      }
    }
  }
  return findings;
}

async function runDeps(cwd, base) {
  const added = addedDependencies(cwd, base);
  if (added.length === 0) {
    console.log("resource-gate deps: no dependency added");
    return [];
  }
  const rows = [];
  for (const dep of added) rows.push(await registryWeight(dep));
  console.log("resource-gate deps: added " + rows.length);
  for (const r of rows) {
    console.log(
      `  ${r.name}@${r.version ?? "?"}  ${r.unpackedKb ?? "?"} KB unpacked  ${r.directDeps ?? "?"} direct deps${r.error ? "  ERROR " + r.error : ""}`,
    );
  }
  const findings = [];
  if (rows.length > BUDGET.dependency.maxAddedPerPullRequest) {
    findings.push({
      rule: "dependency/count",
      detail: `${rows.length} added, ceiling ${BUDGET.dependency.maxAddedPerPullRequest}`,
    });
  }
  return [...findings, ...dependencyWeightFindings(rows)];
}

/**
 * The weight decision as a function of the rows, so a test can make the call without the network.
 * A row carries `dev` from addedDependencies through registryWeight, and this is the only place
 * that decides what it means.
 */
export function dependencyWeightFindings(rows) {
  const findings = [];
  const excepted = new Set((BUDGET.dependency.exceptions ?? []).map((e) => e.name));
  for (const r of rows) {
    if (r.error) {
      findings.push({ rule: "dependency/unmeasured", detail: `${r.name}: ${r.error}` });
    } else if (r.dev) {
      console.log(
        `  ${r.name}@${r.version ?? "?"} ${r.unpackedKb ?? "?"} KB unpacked is a devDependency: counted, not weighed, because it is erased at build and never bundled`,
      );
    } else if (r.unpackedKb > BUDGET.dependency.maxUnpackedKb) {
      if (excepted.has(r.name)) {
        console.log(
          `  ${r.name} is over the ceiling and recorded as an exception in scripts/resource-budget.json; its scope is checked by dependencyScopeFindings`,
        );
        continue;
      }
      findings.push({
        rule: "dependency/weight",
        detail: `${r.name}@${r.version} is ${r.unpackedKb} KB unpacked, ceiling ${BUDGET.dependency.maxUnpackedKb} KB`,
      });
    }
  }
  return findings;
}

/** Bundle bytes and startup against the recorded baseline (main records it, pull requests compare). */
function runBundle(cwd, buildDir, startupMs) {
  const handler = `${cwd}/${buildDir}/server-functions/default/handler.mjs`;
  if (!existsSync(handler)) {
    console.log(`resource-gate bundle: no handler at ${buildDir}/server-functions/default/handler.mjs, skipped`);
    return [];
  }
  const bytes = statSync(handler).size;
  const mb = bytes / (1024 * 1024);
  const budget = BUDGET.publicHandler;
  const findings = [];
  console.log(`resource-gate bundle: handler ${bytes} bytes (${mb.toFixed(2)} MB), budget ${budget.budgetMb} MB`);
  if (mb > budget.budgetMb) {
    findings.push({ rule: "bundle/size", detail: `${mb.toFixed(2)} MB over the ${budget.budgetMb} MB budget` });
  }
  if (startupMs != null) {
    console.log(`resource-gate bundle: startup ${startupMs} ms, ceiling ${budget.startupMs} ms`);
    if (startupMs > budget.startupMs) {
      findings.push({ rule: "bundle/startup", detail: `${startupMs} ms over the ${budget.startupMs} ms ceiling` });
    }
  }
  const baselinePath = `${cwd}/scripts/resource-baseline.json`;
  if (existsSync(baselinePath)) {
    const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
    if (typeof baseline.handlerBytes === "number") {
      const growthKb = Math.round((bytes - baseline.handlerBytes) / 1024);
      console.log(`resource-gate bundle: ${growthKb >= 0 ? "+" : ""}${growthKb} KB against the recorded baseline`);
      if (growthKb > budget.perPullRequestGrowthKb) {
        findings.push({
          rule: "bundle/growth",
          detail: `+${growthKb} KB over the ${budget.perPullRequestGrowthKb} KB allowance for one change`,
        });
      }
    }
    if (typeof baseline.startupMs === "number" && startupMs != null) {
      const allowed = baseline.startupMs * (1 + budget.startupRegressionPercent / 100);
      if (startupMs > allowed) {
        findings.push({
          rule: "bundle/startup-regression",
          detail: `${startupMs} ms is over ${Math.round(allowed)} ms (baseline ${baseline.startupMs} ms + ${budget.startupRegressionPercent}%)`,
        });
      }
    }
  } else {
    console.log("resource-gate bundle: no scripts/resource-baseline.json yet, growth check skipped");
  }
  return findings;
}

/**
 * What the run actually read. A gate that prints only "no finding" says the same thing when it
 * read nothing, and on 2026-12-14 that is how a push to main passed while scanning an empty
 * diff. These two lines make a green run a claim that can be checked.
 */
const DB_CALL = /\.from\s*\(|supabaseServerAdminRequest\s*\(|supabaseServerAnonRequest\s*\(|supabaseServerContentRequest\s*\(|supabasePublicFetch\s*\(|\.rpc\s*\(|fetch\s*\(/;
const BUILDER = /\.from\s*\(|\.select\s*\(/;

function reportScope(added) {
  // Counted through the same reader the rules use, so the coverage line reports what was
  // actually scanned rather than what merely looks like a call.
  const dbLines = added.filter((l) => DB_CALL.test(codeOnly(l.text)));
  const builderLines = added.filter((l) => BUILDER.test(codeOnly(l.text)));
  console.log(
    `resource-gate: read ${added.length} added line(s); ${dbLines.length} mention a database call, ${builderLines.length} use the .from()/.select() builder these rules parse`,
  );
}

function report(findings, label) {
  const summary = process.env.GITHUB_STEP_SUMMARY;
  const lines = findings.length
    ? findings.map((f) => `- ${f.rule}: ${f.file ? f.file + ":" + f.line + " - " : ""}${f.detail}`)
    : [`- ${label}: no finding`];
  for (const l of lines) console.log(l);
  if (summary) {
    try {
      execFileSync("bash", ["-c", `cat >> "$GITHUB_STEP_SUMMARY"`], {
        input: `\n### resource gate: ${label}\n${lines.join("\n")}\n`,
        encoding: "utf8",
      });
    } catch {
      /* the summary is a convenience, the exit code is the gate */
    }
  }
  if (findings.length) {
    console.error(`resource gate failed: ${findings.length} finding(s)`);
    process.exitCode = 1;
  }
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop());
if (isMain) {
  const [mode = "all", arg] = process.argv.slice(2);
  const cwd = process.cwd();
  const base = process.env.RESOURCE_GATE_BASE ?? "origin/main";
  if (mode === "code") {
    const added = addedLines(cwd, base);
    reportScope(added);
    report([...codeFindings(cwd, added), ...routeFindings(cwd, added, base)], "code and route");
  }
  else if (mode === "deps") report([...(await runDeps(cwd, base)), ...dependencyScopeFindings(cwd)], "deps");
  else if (mode === "bundle") {
    const startup = process.env.RESOURCE_GATE_STARTUP_MS ? Number(process.env.RESOURCE_GATE_STARTUP_MS) : null;
    report(runBundle(cwd, arg ?? ".open-next", startup), "bundle");
  } else if (mode === "all") {
    const added = addedLines(cwd, base);
    reportScope(added);
    const findings = [
      ...codeFindings(cwd, added),
      ...routeFindings(cwd, added, base),
      ...(await runDeps(cwd, base)),
      ...dependencyScopeFindings(cwd),
    ];
    report(findings, "code and deps");
  } else {
    console.error(`unknown mode ${mode}: use code, deps, bundle or all`);
    process.exit(2);
  }
}

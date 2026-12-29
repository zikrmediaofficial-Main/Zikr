// Every admin page wears one frame: the shared header, one Container, one h1 that nobody wrote by hand.
//
// This is a ratchet, not a wall. Sixty pages do not convert in one commit, and a gate that stays red
// until the last one lands is a gate nobody can merge behind - the same shape as the deploy that has
// the whole night blocked. So the offenders are counted in a baseline file next to this test:
//
//   scripts/tests/admin-page-frame.baseline.json
//
// The test fails when the set of offenders grows, passes when it stays the same, and each conversion
// batch shrinks the baseline in its own commit. The last batch takes it to zero and deletes both the
// file and the mechanism. Entries that are already fixed but still listed are reported, not failed,
// so a fix made in another lane does not turn this gate red for the person who made it.
//
// Why a graph and not a grep. The rule is "no admin page writes its own page heading", and a heading
// arrives by four routes a search for "<h1" misses: an inline element, a component in a neighbouring
// file, a dynamic tag (`const Tag = "h1"`), and an HTML string handed to dangerouslySetInnerHTML. So
// this walks the real module graph from each page through its imports and holds every module it
// reaches to the rule. At baseline that found 55 heading writers, eight of them shared components
// (admin-section-hub, admin-platform-command-center, kids-content-manager, media-client,
// sections-client, social-client, written-studio-client, admin-video-clips-client) that no page-file
// search would ever have caught.
//
// The hole, stated rather than hidden: this reads source, it does not render. A heading produced by a
// package (a markdown renderer) or by data at request time (an HTML string from the database) is
// invisible here, because the literal never appears in our code. A page title written as a styled
// <h2> also passes, because the rule is about the page heading, not every large line of type.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const ROOT = process.cwd();
const ADMIN = join(ROOT, "src/app/(ar)/admin");
const HEADER = join(ROOT, "src/features/admin/components/ui/admin-page-header.tsx");
const SRC = join(ROOT, "src");
const BASELINE = join(ROOT, "scripts/tests/admin-page-frame.baseline.json");
const UPDATE = process.argv.includes("--update");

/** Comments carry prose about headings; only code counts. */
function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
}

function pageFiles(dir, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) pageFiles(path, found);
    else if (entry.name === "page.tsx") found.push(path);
  }
  return found;
}

function resolveSpecifier(fromFile, specifier) {
  let base;
  if (specifier.startsWith("@/")) base = join(SRC, specifier.slice(2));
  else if (specifier.startsWith(".")) base = resolve(dirname(fromFile), specifier);
  else return null;
  for (const candidate of [base, `${base}.tsx`, `${base}.ts`, `${base}.mjs`, `${base}.js`, join(base, "index.tsx"), join(base, "index.ts")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

function importsOf(source) {
  const specifiers = [];
  for (const pattern of [
    /\bimport\s+(?:type\s+)?[^;"']*?\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\bexport\s+[^;"']*?\bfrom\s*["']([^"']+)["']/g,
  ]) {
    for (const match of source.matchAll(pattern)) specifiers.push(match[1]);
  }
  return specifiers;
}

/** Every module a page pulls in, transitively, inside our own source tree. */
function graphOf(entry) {
  const seen = new Set();
  const queue = [entry];
  while (queue.length) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    for (const specifier of importsOf(stripComments(readFileSync(file, "utf8")))) {
      const resolved = resolveSpecifier(file, specifier);
      if (resolved && !seen.has(resolved)) queue.push(resolved);
    }
  }
  return seen;
}

/** Every route a heading can be written by, so a failure names the route rather than the word. */
const HEADING_ROUTES = [
  ["an inline <h1> element", /<h1[\s/>]/],
  ["a JSX factory call", /\b(?:createElement|jsx|jsxs|_jsx|_jsxs)\s*\(\s*["'`]h1["'`]/],
  ["an as=\"h1\" escape hatch", /\bas\s*=\s*\{?\s*["'`]h1["'`]/],
  ["an aria-level={1} heading", /aria-level\s*=\s*\{?\s*["'`]?1["'`]?/],
  ["an HTML string carrying a heading", /["'`][^"'`]*<h1[\s/>]/],
  ["the tag name h1", /["'`]h1["'`]/],
  ["the tag name h1", /\bh1\b/],
];

const pages = pageFiles(ADMIN).sort();
assert.ok(pages.length >= 60, `expected the admin tree to hold its pages; found ${pages.length}`);

// A redirect stub renders nothing, so it has no frame to wear. It is reported as skipped, not
// silently dropped, until the phase that deletes those routes lands.
const stubs = new Set(
  pages
    .filter((page) => {
      const source = readFileSync(page, "utf8");
      return /redirect\(|permanentRedirect\(/.test(source) && source.split("\n").length < 12;
    })
    .map((page) => relative(ROOT, page)),
);

const headingWriters = [];
const noHeader = [];
const noContainer = [];

for (const page of pages) {
  const rel = relative(ROOT, page);
  if (stubs.has(rel)) continue;
  const source = stripComments(readFileSync(page, "utf8"));
  if (!/<AdminPageHeader[\s/>]/.test(source)) noHeader.push(rel);
  if (!/<Container[\s/>]/.test(source)) noContainer.push(rel);

  const seen = new Set();
  for (const file of graphOf(page)) {
    if (file === HEADER || seen.has(file)) continue;
    seen.add(file);
    const code = stripComments(readFileSync(file, "utf8"));
    const route = HEADING_ROUTES.find(([, matcher]) => matcher.test(code));
    if (route) headingWriters.push(`${relative(ROOT, file)} - ${route[0]}`);
  }
}

const current = {
  pagesWithoutHeader: [...new Set(noHeader)].sort(),
  pagesWithoutContainer: [...new Set(noContainer)].sort(),
  headingWriters: [...new Set(headingWriters)].sort(),
};

if (UPDATE) {
  writeFileSync(BASELINE, `${JSON.stringify(current, null, 2)}\n`);
  console.log(
    `admin-page-frame: baseline written - ${current.pagesWithoutHeader.length} pages without a header, ` +
      `${current.pagesWithoutContainer.length} without a Container, ${current.headingWriters.length} heading writers`,
  );
  process.exit(0);
}

assert.ok(existsSync(BASELINE), "the ratchet baseline is missing; run this test with --update once to write it");
const baseline = JSON.parse(readFileSync(BASELINE, "utf8"));

function grew(kind, found, allowed) {
  return found.filter((entry) => !allowed.includes(entry));
}

const newHeaders = grew("header", current.pagesWithoutHeader, baseline.pagesWithoutHeader);
const newContainers = grew("container", current.pagesWithoutContainer, baseline.pagesWithoutContainer);
const newWriters = grew("heading", current.headingWriters, baseline.headingWriters);

const shrunk = {
  pagesWithoutHeader: baseline.pagesWithoutHeader.filter((entry) => !current.pagesWithoutHeader.includes(entry)),
  pagesWithoutContainer: baseline.pagesWithoutContainer.filter((entry) => !current.pagesWithoutContainer.includes(entry)),
  headingWriters: baseline.headingWriters.filter((entry) => !current.headingWriters.includes(entry)),
};
const stale = shrunk.pagesWithoutHeader.length + shrunk.pagesWithoutContainer.length + shrunk.headingWriters.length;
if (stale > 0) {
  console.log(
    `admin-page-frame: ${stale} baseline entr${stale === 1 ? "y is" : "ies are"} already fixed - shrink the baseline in the next batch:\n  ` +
      [...shrunk.pagesWithoutHeader, ...shrunk.pagesWithoutContainer, ...shrunk.headingWriters].join("\n  "),
  );
}

assert.deepEqual(newWriters, [], `these modules write a page heading instead of using AdminPageHeader:\n  ${newWriters.join("\n  ")}`);
assert.deepEqual(newHeaders, [], `these admin pages do not render AdminPageHeader:\n  ${newHeaders.join("\n  ")}`);
assert.deepEqual(newContainers, [], `these admin pages render outside a Container:\n  ${newContainers.join("\n  ")}`);

console.log(
  `admin-page-frame: ${pages.length} pages (${stubs.size} redirect stubs skipped); ` +
    `remaining to convert: ${current.pagesWithoutHeader.length} headers, ${current.pagesWithoutContainer.length} Containers, ` +
    `${current.headingWriters.length} heading writers`,
);

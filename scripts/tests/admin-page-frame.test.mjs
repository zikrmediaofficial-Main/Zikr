// Every admin page wears one frame: the shared header, one Container, one h1 that nobody wrote by hand.
//
// This is a ratchet, not a wall. Sixty pages do not convert in one commit, and a gate that stays red
// until the last one lands is a gate nobody can merge behind. So the offenders are counted in a
// baseline file next to this test:
//
//   scripts/tests/admin-page-frame.baseline.json
//
// The test fails when the set of offenders grows, passes when it stays the same, and each conversion
// batch shrinks the baseline in its own commit. The last batch takes it to zero and deletes both the
// file and the mechanism. Entries that are already fixed but still listed are reported, not failed,
// so a fix made in another lane does not turn this gate red for the person who made it.
//
// Why a graph and not a grep. The rule is "no admin page writes its own page heading", and a heading
// arrives by routes a search for "<h1" misses: an inline element, a component in a neighbouring file,
// a client component, a one-line re-export, a dynamic tag (`const Tag = "h1"`), and an HTML string
// handed to dangerouslySetInnerHTML. So this walks the real module graph from each page through its
// imports and holds every module it reaches to the rule. At baseline that found 55 heading writers,
// eight of them shared components (admin-section-hub, admin-platform-command-center,
// kids-content-manager, media-client, sections-client, social-client, written-studio-client,
// admin-video-clips-client) that no page-file search would ever have caught.
//
// A graph walk is only worth what its silence is worth. If an import does not resolve, the walk just
// stops there and the page reads as unframed - the same wrong-but-clean answer a grep gives. So an
// internal import that points into a directory that exists but names a file that does not is now a
// reported error naming the page, the specifier and the path it expected. That is how a renamed
// component surfaces as itself instead of as five mystery pages.
//
// The hole, stated rather than hidden: this reads source, it does not render. A heading produced by a
// package (a markdown renderer) or by data at request time (an HTML string from the database) is
// invisible here, because the literal never appears in our code. A page title written as a styled
// <h2> also passes, because the rule is about the page heading, not every large line of type.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";

const ROOT = process.cwd();
const ADMIN = join(ROOT, "src/app/(ar)/admin");
const HEADER = join(ROOT, "src/features/admin/components/ui/admin-page-header.tsx");
const SRC = join(ROOT, "src");
const BASELINE = join(ROOT, "scripts/tests/admin-page-frame.baseline.json");
const UPDATE = process.argv.includes("--update");

const HEADER_MARK = /<AdminPageHeader[\s/>]/;
const CONTAINER_MARK = /<Container[\s/>]/;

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

function candidatePaths(base) {
  return [base, `${base}.tsx`, `${base}.ts`, `${base}.mjs`, `${base}.js`, join(base, "index.tsx"), join(base, "index.ts")];
}

/**
 * Resolve one import specifier.
 *
 * `resolved` is the file, or null when the import leaves our source tree. `missing` is set when the
 * import stays inside a directory we do have but names nothing there: a rename, a move, a typo. That
 * is the case that must never be silent, because the page it belongs to then reads as unframed.
 */
function resolveSpecifier(fromFile, specifier) {
  let base;
  if (specifier.startsWith("@/")) base = join(SRC, specifier.slice(2));
  else if (specifier.startsWith(".")) base = resolve(dirname(fromFile), specifier);
  else return { resolved: null, missing: null };

  for (const candidate of candidatePaths(base)) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return { resolved: candidate, missing: null };
  }
  // Only loud when the import points into a directory this checkout actually has. A partial or
  // sparse checkout is missing whole trees, and those are not renames.
  const anchor = specifier.startsWith("@/") ? dirname(base) : dirname(base);
  const missing = existsSync(anchor) ? base : null;
  return { resolved: null, missing };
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

/** Every module an entry pulls in, transitively, inside our own source tree. */
function graphOf(entry) {
  const files = new Set();
  const unresolved = [];
  const queue = [entry];
  while (queue.length) {
    const file = queue.shift();
    if (files.has(file)) continue;
    files.add(file);
    for (const specifier of importsOf(stripComments(readFileSync(file, "utf8")))) {
      const { resolved, missing } = resolveSpecifier(file, specifier);
      if (resolved && !files.has(resolved)) queue.push(resolved);
      if (missing) unresolved.push(`${relative(ROOT, file)} imports "${specifier}" - expected ${relative(ROOT, missing)}`);
    }
  }
  return { files, unresolved };
}

/** Does this entry render the frame itself, or reach a module that does? */
function isFramed(entry, mark) {
  const { files } = graphOf(entry);
  return [...files].some((file) => mark.test(stripComments(readFileSync(file, "utf8"))));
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

/**
 * The detector's own three proofs, on fixtures rather than on the panel, because a graph walk that
 * always says "framed" passes every page and tests nothing. Each case is the shape that broke a
 * previous version of this file:
 *   - a page that renders a client component whose file contains the header: framed
 *   - a page that re-exports a module with the header: framed
 *   - a page that renders a client component with no header anywhere in its graph: NOT framed
 */
function proveDetector() {
  const dir = mkdtempSync(join(tmpdir(), "admin-frame-proof-"));
  const write = (path, body) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), body);
  };
  const HEAD = 'import { AdminPageHeader } from "./header";\nexport function Frame(){ return <AdminPageHeader title="x" />; }\n';

  write("case-a/page.tsx", 'import { Frame } from "../a-component";\nexport default function P(){ return <Frame />; }\n');
  write("a-component.tsx", HEAD);

  write("case-b/page.tsx", 'export { default } from "../b-component";\n');
  write("b-component.tsx", HEAD);

  write("case-c/page.tsx", 'import { Plain } from "../c-component";\nexport default function P(){ return <Plain />; }\n');
  write("c-component.tsx", "export function Plain(){ return <div>no heading</div>; }\n");

  write("header.tsx", 'export function AdminPageHeader({ title }: { title: string }){ return <h1>{title}</h1>; }\n');

  const results = {
    rendersClientComponentWithHeader: isFramed(join(dir, "case-a/page.tsx"), HEADER_MARK),
    reExportsModuleWithHeader: isFramed(join(dir, "case-b/page.tsx"), HEADER_MARK),
    rendersComponentWithoutHeader: isFramed(join(dir, "case-c/page.tsx"), HEADER_MARK),
  };
  rmSync(dir, { recursive: true, force: true });

  assert.deepEqual(results, {
    rendersClientComponentWithHeader: true,
    reExportsModuleWithHeader: true,
    rendersComponentWithoutHeader: false,
  }, `the detector no longer tells a framed page from an unframed one: ${JSON.stringify(results)}`);
}

proveDetector();

const pages = pageFiles(ADMIN).sort();

// A floor, not a census. This number was 60 and the tree held exactly 60, so the first section move
// to retire a page turned it into a failure about arithmetic rather than about a frame - the same
// shape as every other red tonight, a guard asserting on a literal that changed. What the floor
// exists to catch is a walker that found nothing: a renamed directory, a broken walk. It sits well
// below the real count and says so; the per-page assertions below are the check that measures.
const MIN_ADMIN_PAGES = 50;
assert.ok(
  pages.length >= MIN_ADMIN_PAGES,
  `the admin page walk found ${pages.length} pages, below the floor of ${MIN_ADMIN_PAGES}: that is the walker failing, not the tree shrinking`,
);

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
const unresolvedImports = [];
const handWrittenTabs = [];
const doubledHeaders = [];

for (const page of pages) {
  const rel = relative(ROOT, page);
  if (stubs.has(rel)) continue;

  const { files, unresolved } = graphOf(page);
  unresolvedImports.push(...unresolved);
  if (!isFramed(page, HEADER_MARK)) noHeader.push(rel);
  if (!isFramed(page, CONTAINER_MARK)) noContainer.push(rel);
  // Two frames on one page is a page wearing two headers - the shape a panel picks up when the
  // route it used to be is folded into another page. It is always a defect, so it is not ratcheted.
  const frames = [...files].filter((file) => HEADER_MARK.test(stripComments(readFileSync(file, "utf8"))));
  if (frames.length > 1) doubledHeaders.push(`${rel} - ${frames.map((file) => relative(ROOT, file)).join(", ")}`);

  const seen = new Set();
  for (const file of files) {
    if (file === HEADER || seen.has(file)) continue;
    seen.add(file);
    const code = stripComments(readFileSync(file, "utf8"));
    const route = HEADING_ROUTES.find(([, matcher]) => matcher.test(code));
    if (route) headingWriters.push(`${relative(ROOT, file)} - ${route[0]}`);
    // A tab bar is one component too. A page or a component that draws its own nav of tabs is the
    // same drift as a hand-written header, one row lower.
    if (/<nav[^>]*aria-label="[^"]*تبويب|role="tablist"/.test(code)) handWrittenTabs.push(relative(ROOT, file));
  }
}

const current = {
  pagesWithoutHeader: [...new Set(noHeader)].sort(),
  pagesWithoutContainer: [...new Set(noContainer)].sort(),
  headingWriters: [...new Set(headingWriters)].sort(),
  handWrittenTabBars: [...new Set(handWrittenTabs)].sort(),
};

if (UPDATE) {
  writeFileSync(BASELINE, `${JSON.stringify(current, null, 2)}\n`);
  console.log(
    `admin-page-frame: baseline written - ${current.pagesWithoutHeader.length} pages without a header, ` +
      `${current.pagesWithoutContainer.length} without a Container, ${current.headingWriters.length} heading writers`,
  );
  process.exit(0);
}

assert.deepEqual(
  [...new Set(unresolvedImports)].sort(),
  [],
  `an admin page imports a module that is not there, so its frame cannot be checked:\n  ${[...new Set(unresolvedImports)].sort().join("\n  ")}`,
);

assert.ok(existsSync(BASELINE), "the ratchet baseline is missing; run this test with --update once to write it");
const baseline = JSON.parse(readFileSync(BASELINE, "utf8"));

function grew(found, allowed) {
  return found.filter((entry) => !allowed.includes(entry));
}

const newHeaders = grew(current.pagesWithoutHeader, baseline.pagesWithoutHeader);
const newContainers = grew(current.pagesWithoutContainer, baseline.pagesWithoutContainer);
const newWriters = grew(current.headingWriters, baseline.headingWriters);
const newTabs = grew(current.handWrittenTabBars, baseline.handWrittenTabBars ?? []);

const shrunk = [
  ...baseline.pagesWithoutHeader.filter((entry) => !current.pagesWithoutHeader.includes(entry)),
  ...baseline.pagesWithoutContainer.filter((entry) => !current.pagesWithoutContainer.includes(entry)),
  ...baseline.headingWriters.filter((entry) => !current.headingWriters.includes(entry)),
  ...(baseline.handWrittenTabBars ?? []).filter((entry) => !current.handWrittenTabBars.includes(entry)),
];
if (shrunk.length > 0) {
  console.log(
    `admin-page-frame: ${shrunk.length} baseline entr${shrunk.length === 1 ? "y is" : "ies are"} already fixed - shrink the baseline in the next batch:\n  ${shrunk.join("\n  ")}`,
  );
}

assert.deepEqual(newWriters, [], `these modules write a page heading instead of using AdminPageHeader:\n  ${newWriters.join("\n  ")}`);
assert.deepEqual(newHeaders, [], `these admin pages do not render AdminPageHeader:\n  ${newHeaders.join("\n  ")}`);
assert.deepEqual(newContainers, [], `these admin pages render outside a Container:\n  ${newContainers.join("\n  ")}`);
assert.deepEqual(newTabs, [], `these modules draw their own tab bar instead of using AdminTabBar:\n  ${newTabs.join("\n  ")}`);
assert.deepEqual(
  doubledHeaders,
  [],
  `these admin pages render two page headers at once:\n  ${doubledHeaders.join("\n  ")}`,
);

// Offenders that are a decision rather than a debt. The reason is written down where the decision is,
// so the next person finds it instead of re-litigating it.
for (const [entry, reason] of Object.entries(baseline.reasons ?? {})) {
  const isOffender =
    current.headingWriters.includes(entry) ||
    current.pagesWithoutHeader.includes(entry) ||
    current.pagesWithoutContainer.includes(entry) ||
    current.handWrittenTabBars.includes(entry);
  if (isOffender) {
    console.log(`admin-page-frame: documented exception - ${entry}: ${reason}`);
  }
}

console.log(
  `admin-page-frame: ${pages.length} pages (${stubs.size} redirect stubs skipped); ` +
    `remaining to convert: ${current.pagesWithoutHeader.length} headers, ${current.pagesWithoutContainer.length} Containers, ` +
    `${current.headingWriters.length} heading writers, ${current.handWrittenTabBars.length} hand-written tab bars`,
);

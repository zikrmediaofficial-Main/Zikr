/**
 * A feature nobody can press is not shipped.
 *
 * Twice on 2026-12-16 a feature landed complete - store, routes, migration, component, test - and the
 * one line that renders it on a page was not there. The TikTok creator card was reachable only by
 * typing its route; the deploy carried everything except the entry point, and every file a listing
 * would check was present. A diff review does not catch this, because nothing is missing from the
 * diff: the wiring was never added, or was dropped when a page was refactored.
 *
 * So each entry in scripts/feature-entry-points.json names a page, the component a person reaches the
 * feature through, and why it matters. This checks three things per entry, and the third is the one
 * that matters: the component file exists, the page imports it, and the page actually renders it as
 * an element. An import that is never used is not an entry point.
 *
 * What this deliberately does not do: it is not a route graph and it does not try to prove a feature
 * works. It answers one question - is the thing a person presses still on the page. Correctness is a
 * different class and needs a test on the value, which is why #620's sample-as-total defect is not
 * something this could ever have caught.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const ENTRIES_PATH = "scripts/feature-entry-points.json";
const entries = JSON.parse(readFileSync(ENTRIES_PATH, "utf8"));

assert.ok(Array.isArray(entries) && entries.length > 0, `${ENTRIES_PATH} names no entry points`);

/** `@/x/y` is `src/x/y`; a relative specifier is resolved against the page's directory. */
function resolveSpecifier(page, specifier) {
  const withExtensions = [specifier, `${specifier}.tsx`, `${specifier}.ts`];
  const bases = specifier.startsWith("@/")
    ? withExtensions.map((candidate) => "src/" + candidate.slice(2))
    : withExtensions.map((candidate) => new URL(candidate, `file://${process.cwd()}/${page}`).pathname);
  return bases.find((candidate) => existsSync(candidate)) ?? null;
}

const problems = [];

for (const entry of entries) {
  const { what, page, renders, because } = entry;
  const label = `${what} (${renders} on ${page})`;

  if (!page || !renders) {
    problems.push(`${what}: the entry needs both a page and a component name`);
    continue;
  }
  if (!existsSync(page)) {
    problems.push(`${label}: the page does not exist`);
    continue;
  }

  const source = readFileSync(page, "utf8");

  const importPattern = /import\s+(?:[\w*\s{},]+\s+from\s+)?["']([^"']+)["']/g;
  let importedFrom = null;
  for (const match of source.matchAll(importPattern)) {
    if (new RegExp(`\\b${renders}\\b`).test(match[0])) {
      importedFrom = match[1];
      break;
    }
  }
  if (!importedFrom) {
    problems.push(`${label}: the page no longer imports ${renders}. ${because}`);
    continue;
  }

  const resolved = resolveSpecifier(page, importedFrom);
  if (!resolved) {
    problems.push(`${label}: the page imports ${renders} from "${importedFrom}", which resolves to no file`);
    continue;
  }

  if (!new RegExp(`<${renders}[\\s/>]`).test(source)) {
    problems.push(`${label}: ${renders} is imported but never rendered on the page. ${because}`);
  }
}

assert.deepEqual(problems, [], `a feature entry point is missing:\n${problems.join("\n")}`);

console.log(
  `feature-entry-points: ${entries.length} entry point(s) still rendered where a person reaches them`,
);

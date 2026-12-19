/**
 * The error-shell guard, proved both ways.
 *
 * The guard exists because four pages answered status 200 with an error document on
 * production on 19 December 2026 (see scripts/lib/error-shell.mjs for the four routes and the
 * evidence). A status-code check cannot see that, so the check is about the document.
 *
 * This file proves three things and none of them is "the guard ran":
 *
 *   1. the classifier says yes to a shell and no to a real page, including the not-found
 *      document, which is a shell on purpose and must not fail a deploy;
 *   2. the deploy step itself fails on a build tree that carries one, naming the route - run
 *      as a process, against a fixture tree, because that is how the deploy runs it;
 *   3. the same step passes on the same tree once the shell is gone, so the failure above is
 *      the shell and not the fixture.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  ERROR_SHELL_MARKER,
  findErrorShells,
  findExemptErrorShells,
  isErrorShell,
} from "../lib/error-shell.mjs";

const HEALTHY = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><title>ZIKR</title></head><body><h1>الدروس</h1></body></html>`;
const SHELL = `<!DOCTYPE html><html id="__next_error__"><head><title>ZIKR</title></head><body></body></html>`;
const NOT_FOUND = `<!DOCTYPE html><html id="__next_error__"><head><title>غير موجود</title></head><body>404</body></html>`;

// 1. The classifier.
assert.equal(isErrorShell(SHELL), true, "a document that opens with the error boundary is a shell");
assert.equal(isErrorShell(HEALTHY), false, "a rendered page is not a shell");
assert.equal(isErrorShell(undefined), false, "a cache entry with no html is not evidence of a shell");
assert.ok(SHELL.includes(ERROR_SHELL_MARKER));

assert.deepEqual(
  findErrorShells([
    { route: "/en/lessons", html: SHELL },
    { route: "/en/dua", html: HEALTHY },
  ]),
  [{ route: "/en/lessons", source: "" }],
  "a prerendered page that is a shell is a violation",
);

assert.deepEqual(
  findErrorShells([{ route: "/404", html: NOT_FOUND }]),
  [],
  "the not-found document renders through the same boundary and is not a violation",
);

// The global error boundary is a shell on purpose. This case is in the test because the guard
// refused a real deploy on it: 19 December 2026, step 27, "7080 prerendered documents read for
// an error shell, 1 found", naming /_global-error. A guard that has only been shown the cases
// its author thought of is a guard that will stop a deploy on the one they did not.
assert.deepEqual(
  findErrorShells([{ route: "/_global-error", html: SHELL }]),
  [],
  "the global error boundary is an error document on purpose and must not fail a deploy",
);
assert.deepEqual(
  findErrorShells([
    { route: "/_global-error", html: SHELL },
    { route: "/en/lessons", html: SHELL },
  ]),
  [{ route: "/en/lessons", source: "" }],
  "exempting the global error boundary must not exempt a real page",
);

// The exempt count is what keeps "0 found" legible. The exemption skips a route before detection,
// so a passing run and a run that never looked both print 0 found; the exempt count is the only
// difference between them. This asserts it on the classifier and then on the deploy step's own
// output, because the line is what the next reader of a deploy log will see.
assert.deepEqual(
  findExemptErrorShells([{ route: "/_global-error", html: SHELL }]),
  [{ route: "/_global-error", source: "" }],
  "an exempt document that is a shell must be counted, so a run that found 0 can say what it skipped",
);
assert.deepEqual(
  findExemptErrorShells([{ route: "/_global-error", html: HEALTHY }]),
  [],
  "an exempt route whose document is a real page was not skipped, so it must not be counted",
);
assert.deepEqual(
  findExemptErrorShells([{ route: "/en/lessons", html: SHELL }]),
  [],
  "a non-exempt shell is a violation, not an exemption; counting it here would hide it",
);

// 2 and 3. The deploy step, run as the deploy runs it.
const root = mkdtempSync(join(tmpdir(), "prerendered-shell-"));
const script = join(process.cwd(), "scripts", "verify-prerendered-content.mjs");

function runGuard() {
  return spawnSync(process.execPath, [script, "--root", root, "--config", join(root, "markers.json")], {
    encoding: "utf8",
  });
}

try {
  writeFileSync(join(root, "markers.json"), JSON.stringify({ pages: [] }));
  mkdirSync(join(root, "assets", "en"), { recursive: true });
  mkdirSync(join(root, "cache", "$", "en"), { recursive: true });
  writeFileSync(join(root, "assets", "index.html"), HEALTHY);
  // The two places a document can come from: published as a file, and baked in the prerender
  // cache without being published. /en/stories was the second shape.
  writeFileSync(join(root, "assets", "en", "lessons.html"), SHELL);
  writeFileSync(join(root, "cache", "$", "en", "stories.cache"), JSON.stringify({ html: SHELL }));
  writeFileSync(join(root, "assets", "404.html"), NOT_FOUND);

  const failing = runGuard();
  assert.equal(failing.status, 1, `the guard must fail on a shell:\n${failing.stdout}${failing.stderr}`);
  const output = `${failing.stdout}${failing.stderr}`;
  assert.match(output, /2 found, 1 exempt/, `the failure line must separate found from exempt:\n${output}`);
  assert.match(output, /FAIL \/en\/lessons/, `the failure must name the published shell route:\n${output}`);
  assert.match(output, /FAIL \/en\/stories/, `the failure must name the cached shell route:\n${output}`);
  assert.doesNotMatch(output, /FAIL \/404/, `the not-found document must not be reported:\n${output}`);

  // The same tree, with the two shells replaced by real documents.
  writeFileSync(join(root, "assets", "en", "lessons.html"), HEALTHY);
  writeFileSync(join(root, "cache", "$", "en", "stories.cache"), JSON.stringify({ html: HEALTHY }));

  // A tree with nothing in it must not pass: a guard that reads nothing has checked nothing.
  const emptyRoot = mkdtempSync(join(tmpdir(), "prerendered-empty-"));
  try {
    writeFileSync(join(emptyRoot, "markers.json"), JSON.stringify({ pages: [] }));
    const empty = spawnSync(
      process.execPath,
      [script, "--root", emptyRoot, "--config", join(emptyRoot, "markers.json")],
      { encoding: "utf8" },
    );
    assert.equal(empty.status, 1, "the guard must refuse a tree it read nothing from");
    assert.match(
      `${empty.stdout}${empty.stderr}`,
      /no prerendered document was found/,
      "the refusal must say it read nothing rather than reporting a pass",
    );
  } finally {
    rmSync(emptyRoot, { recursive: true, force: true });
  }

  const passing = runGuard();
  assert.equal(passing.status, 0, `the guard must pass once no shell is left:\n${passing.stdout}${passing.stderr}`);
  assert.match(
    passing.stdout,
    /4 prerendered documents read for an error shell, 0 found, 1 exempt/,
    "a passing run must say how many documents it read, so a run that read none is visible, and "
      + "how many shells it exempted, so a run that was never asked is visible too",
  );
  // The fixture's exempt shell is assets/404.html: NOT_FOUND carries the marker and /404 is exempt.
  // This is the exact shape that misled a reader on 19 December 2026 - a line ending in "0 found"
  // with nothing beside it - so the line must now name what it skipped.
  assert.match(
    passing.stdout,
    /exempt, an error document on purpose: \/404/,
    "the run must name the exempt documents rather than only counting them",
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}

console.log("prerendered-error-shell: ok (classifier, exempt count, deploy step fails on a shell, passes without one)");

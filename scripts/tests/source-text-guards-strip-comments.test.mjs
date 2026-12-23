/**
 * A guard that matches source text must not be satisfiable by prose.
 *
 * This is the ratchet behind the class, not another instance of it. Three guards in this suite were
 * fooled in one day by the same trick - writing about the thing instead of doing it:
 *
 *   - github-user-agent-everywhere was satisfied by a comment reading "no User-Agent" on a file
 *     that sent no header;
 *   - app-timeouts-below-role-limits skipped nine real request timeouts because a comment sat
 *     between the call and its option;
 *   - admin-video-retry-step-up stayed green with the real `requireAdminApi('kids.manage')` call
 *     commented out, because the comment left behind still contained the permission name.
 *
 * Each was fixed by reading the file through `stripComments` (`scripts/lib/source-code.mjs`). There
 * are 186 test files that assert on source text and only a handful were fixed by hand, so this
 * file holds the rest: every test that asserts a token is present in source it read off disk is an
 * offender until it strips comments, and the list can only get shorter.
 *
 * WHAT COUNTS AS AN OFFENDER
 *   - a presence assertion over source text: `assert.ok(x.includes(...))`, `assert.match(x, /.../)`,
 *     `assert.ok(/.../.test(x))`. Presence, not absence: `assert.ok(!x.includes(...))` cannot be
 *     satisfied by prose, it can only be broken by it.
 *   - a read of a migration `.sql` file. The stripper understands `//` and `/* *\/`, not `--`, so a
 *     `--` comment in a migration can still satisfy a migration assertion. Those reads are counted
 *     so the number cannot look finished while they are still raw.
 *
 * WHAT DOES NOT COUNT, and why the exclusion is by rule rather than by list
 *   - a test that imports `stripComments` is assumed to strip. That is the only way to leave this
 *     baseline: adopt the stripper. There is no opt-out list, because an opt-out list is how a
 *     ratchet becomes decoration.
 *   - files with no presence assertion and no migration read are not offenders at all, so the
 *     baseline is the honest size of the class rather than the size of the suite.
 *
 * FAIL CLOSED IN BOTH DIRECTIONS, as `app-timeouts-baseline.json` does: a new offender is red, and
 * a recorded offender that has stopped offending is red too, because a baseline entry nobody removes
 * becomes a permanent exemption. The entry leaves in the change that fixed it.
 *
 * WHAT IT SCANS
 *   - `scripts/tests`, assertion by assertion, as it always has.
 *   - `scripts` (everything else under it except `scripts/lib`), file by file. That half was outside
 *     the instrument until the day a green ratchet read "the tests are clean" while 42 scripts that a
 *     reader trusts to fail were asserting on source text with nothing stripping comments - and four
 *     of them, the admin API, admin page, auth and canonical gates, each passed with the real guard
 *     commented out. A boundary of the instrument is not a boundary of the class, and a ratchet that
 *     does not say where it stops produces confidence in a measurement that never covered the thing.
 *   - the unit differs on purpose. A test asserts on one line; a script opens `if (` on one line,
 *     lists four negated `.includes()` across the next four, and pushes the failure on the sixth.
 *     Keying those individually would make the baseline unreadable without making the fix smaller -
 *     the fix is the same one line either way, read the file through `stripComments`. So each script
 *     is one entry naming its count and its first line.
 *
 * KEYED BY THE ASSERTION, NOT THE LINE. A keyed-by-line ratchet reds whenever unrelated lines are
 * added above an offender, which teaches everyone to rewrite the baseline without reading it. The
 * line stays in the failure message, where it is useful.
 */
import assert from "node:assert/strict";
import { appendFileSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const TESTS_DIR = "scripts/tests";
const BASELINE_PATH = "scripts/source-text-guards-baseline.json";

/** A presence assertion over a variable: the subject can be a string read from disk. */
const PRESENCE = /assert\.(ok|match)\(/;
const SUBJECT_TEST = /\.includes\(|\.test\(/;
const NEGATED = /assert\.ok\(\s*!/;
/**
 * A read of a migration file, whose `--` comments `stripComments` does not remove.
 *
 * Wrapped in `stripSqlComments` it is compliant; that is the whole condition, so the check looks at
 * the text before the path rather than at the line the path happens to sit on - the read is
 * routinely written across four lines, and a line-keyed rule would miss or misjudge it.
 */
const MIGRATION_PATH = /readFileSync\(\s*(["'`])([^"'`]*migrations\/[^"'`]*\.sql)\1/g;
const SQL_WRAPPER = "stripSqlComments(";

/**
 * Whether a file's `stripComments(` really strips.
 *
 * The check above finds `stripComments(` before a read, and that was only a naming
 * convention: a wrapper may shadow the stripper's name and do something else, and the
 * guard would take it at its word. A file that imports the stripper and calls it plainly
 * is honest. A file that defines its own `stripComments` must have that definition call
 * one of the names it imported from the shared module - which, if it shadows the name,
 * it can only do under an alias.
 *
 * One level is enough for this class: the failure the ratchet exists for is prose standing
 * in for a call, and a wrapper that never reaches the stripper is the same failure one
 * step removed.
 */
function stripperIsHonest(source) {
  const imported = source.match(/import\s*\{([^}]*)\}\s*from\s*["'][^"']*source-code\.mjs["']/);
  const importedNames = imported
    ? imported[1]
        .split(",")
        .map((name) => name.trim().split(/\s+as\s+/).pop().trim())
        .filter(Boolean)
    : [];
  const definition =
    source.match(/(?:const|let|var)\s+stripComments\s*=\s*([\s\S]{0,300}?);\s*\n/) ??
    source.match(/function\s+stripComments\s*\([^)]*\)\s*\{([\s\S]{0,300}?)\}/);
  if (!definition) return true; // no local wrapper: the call goes to the import
  // The wrapper's own body only. A window of a few hundred characters ran past the end of
  // the definition and found the next honest read in the file, which made a wrapper that
  // returns its input unchanged look honest.
  const body = definition[1];
  return importedNames.some((name) => new RegExp(`\\b${name}\\s*\\(`).test(body));
}

const offenders = [];

// The rule is only worth having if it can fail. Proved on two sources here rather than
// trusted, the same way every other guard in this suite was proved against the code it
// was written for.
assert.equal(
  stripperIsHonest('import { stripComments } from "../lib/source-code.mjs";\nstripComments(readFileSync(p, "utf8"));'),
  true,
  "a plain call to the imported stripper must count as stripping",
);
assert.equal(
  stripperIsHonest(
    'import { stripComments as stripJsComments } from "../lib/source-code.mjs";\nconst stripComments = (source) => normalize(source);\nstripComments(readFileSync(p, "utf8"));',
  ),
  false,
  "a wrapper that shadows the name without calling the import must not count as stripping",
);
assert.equal(
  stripperIsHonest(
    'import { stripComments as stripJsComments } from "../lib/source-code.mjs";\nconst stripComments = (source) => normalize(stripJsComments(source));\nstripComments(readFileSync(p, "utf8"));',
  ),
  true,
  "a wrapper that calls the import under an alias must count as stripping",
);/** Path classification, declared before the suite loop that uses it. */
const DATA_PATH = /\.(?:json|csv|md|txt|ya?ml|toml|sql|svg|xml)["'`]/;
const CODE_PATH = /(?:^|[^\w/])(?:src|scripts)\/|\.(?:ts|tsx|mjs|js|jsx)["'`]/;
function namesCode(text) {
  return CODE_PATH.test(text) && !DATA_PATH.test(text);
}

/**
 * Whether one assertion line is about text this file read off disk.
 *
 * Extracted so the narrowing can be proved rather than trusted: the self-checks below feed it a
 * file that reads a source file and asserts a token in it, and a file that builds a record and
 * asserts a token in that. The first must be an offender and the second must not, or this ratchet
 * has stopped covering the thing it was written for.
 */
function assertsAboutSourceText(source, line) {
  // What a line is allowed to be about. The subject of an assertion has to be text this file read
  // off disk; a string the code under test produced is not source text, and flagging it was the
  // scanner matching the SHAPE of an assertion instead of what it asserts about - the same defect
  // one level up. `record.measured.summary` is a value the gate returned, so a test matching a
  // token in it cannot be satisfied by writing a comment in a source file.
  //
  // The binder is positive and transitive: an identifier holds source text when its initialiser
  // reads a file or refers to one that does, and a for-of over such a list binds its variable too.
  // Anything else - a value returned by the code under test, a literal list, a regular expression,
  // a record destructured out of a verdict - is runtime, and an assertion about it is not this
  // ratchet's subject. The ratchet therefore covers less than it did, deliberately: it now covers
  // assertions about source text and says so, instead of covering every assertion that looks alike.
  const sourceBound = new Set();
  const assignments = [...source.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*([\s\S]{0,400}?);/g)]
    .map((match) => ({ name: match[1], rhs: match[2] }));
  for (const { name, rhs } of assignments) {
    if (/readFileSync\(|readFile\(|\bread\w*\(/.test(rhs)) sourceBound.add(name);
  }
  for (let pass = 0; pass < 4; pass++) {
    for (const { name, rhs } of assignments) {
      if (sourceBound.has(name)) continue;
      if ([...sourceBound].some((id) => new RegExp(`\\b${id}\\b`).test(rhs))) sourceBound.add(name);
    }
    // A for-of binds its variable to source when the list it walks holds source - including a
    // literal list of read results (how a test loops over two entitlement files) and a destructured
    // binding (how another loops over [name, source, fn] tuples built from reads).
    for (const match of source.matchAll(/for\s*\(\s*const\s+(\[[^\]]*\]|[A-Za-z_$][\w$]*)\s+of\s+([\s\S]{0,300}?)\)\s*\{/g)) {
      const iterable = match[2];
      const holdsSource =
        /readFileSync\(|readFile\(|\bread\w*\(/.test(iterable) ||
        [...sourceBound].some((id) => new RegExp(`\\b${id}\\b`).test(iterable));
      if (!holdsSource) continue;
      for (const part of match[1].replace(/[[\]]/g, "").split(",")) {
        const name = part.trim();
        if (/^[A-Za-z_$][\w$]*$/.test(name)) sourceBound.add(name);
      }
    }
  }
  const isAboutSource = (line) => {
    if (/readFileSync\(/.test(line)) return true;
    // The lookbehind keeps a regular-expression flag out of the roots: in `/^on:/m.test(wf)` the
    // character before `.test(` is the `m` flag, not an identifier, and reading it as one made the
    // workflow guards look like assertions about a runtime value.
    const roots = [...line.matchAll(/(?<![/\w$])([A-Za-z_$][\w$]*)(?:\.[A-Za-z_$][\w$]*)*\s*\.(?:includes|test|match)\(/g)]
      .map((match) => match[1]);
    // A receiver that is not an identifier - a regular-expression literal, a String(...) wrap - has
    // no name to look up, so the line is judged by whether it names source text at all. Erring
    // towards flagging is the safe direction: a false entry can be removed when the file adopts the
    // stripper, a missed one protects nothing.
    if (roots.length) return roots.some((id) => sourceBound.has(id));
    return [...sourceBound].some((id) => new RegExp(`\\b${id}\\b`).test(line));
  };
  return isAboutSource(line);
}

// THE NARROWING IS PROVED, not trusted. A ratchet that stopped flagging the thing it was written
// for would still pass every run; these two sources are the difference between narrowed and
// defanged.
assert.equal(
  assertsAboutSourceText(
    'const service = readFileSync("src/features/x/service.ts", "utf8");\nassert.ok(service.includes("requireAdminApi"));',
    'assert.ok(service.includes("requireAdminApi"));',
  ),
  true,
  "an assertion about text read off disk must still be an offender",
);
assert.equal(
  assertsAboutSourceText(
    'const record = approve(week);\nassert.ok(record.measured.summary.includes("week 1 ("));',
    'assert.ok(record.measured.summary.includes("week 1 ("));',
  ),
  false,
  "an assertion about a value the code under test returned is not this ratchet's subject",
);
assert.equal(
  assertsAboutSourceText(
    // source-path-ok: a synthetic fixture string inside this test, not a file it reads
    'const source = readFileSync("src/app/api/x/route.ts", "utf8");\nassert.ok(/requireAdminApi/.test(source));',
    'assert.ok(/requireAdminApi/.test(source));',
  ),
  true,
  "a regular-expression test against source text must still be an offender",
);

for (const name of readdirSync(TESTS_DIR).sort()) {
  if (!/\.(mjs|ts)$/.test(name) || name.includes(".integration")) continue;
  // Not itself: this file holds sample sources as strings in order to prove the narrowing, and a
  // scanner that audits its own fixtures can never be given one.
  if (name === "source-text-guards-strip-comments.test.mjs") continue;
  const path = join(TESTS_DIR, name);
  const source = readFileSync(path, "utf8");
  // A file is asked whether it reads source it did not strip, rather than whether it mentions the
  // stripper. A file that only reads workflows or JSON has nothing to strip, and counting its
  // assertions would put an entry in the baseline that no fix could ever remove.
  // The argument itself must name a source, or the read must be inside a `read`/`readSource`
  // helper (whose callers pass source paths). A window around the call was too loose: a file that
  // only reads workflows was being counted because a path appeared in an assertion string nearby.
  const rawSourceReads = [...source.matchAll(/readFileSync\(([^)]*)\)/g)].filter((match) => {
    const arg = match[1];
    const before = source.slice(Math.max(0, match.index - 200), match.index);
    if (before.includes("stripComments(") && stripperIsHonest(source)) return false;
    if (/(?:src|scripts)\/[^"'`]*\.(?:ts|tsx|mjs)/.test(arg)) return true;
    return /const (?:read|readSource) = \([^)]*\) =>\s*$/.test(before) && !before.includes("stripComments(");
  }).length;
  const strips = rawSourceReads === 0;
  const aboutSourceText = (line) => assertsAboutSourceText(source, line);
  const lines = source.split("\n");
  for (const match of source.matchAll(MIGRATION_PATH)) {
    const before = source.slice(Math.max(0, match.index - 200), match.index);
    if (before.includes(SQL_WRAPPER)) continue;
    const line = source.slice(0, match.index).split("\n").length;
    offenders.push({
      key: `${path}  migration read: ${match[2]}`,
      message: `${path}:${line}  reads ${match[2]} without stripSqlComments, so a -- comment can stand in for the statement`,
    });
  }
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (strips) return;
    if (!PRESENCE.test(line) || NEGATED.test(line) || !SUBJECT_TEST.test(line)) return;
    if (!aboutSourceText(line)) return;
    offenders.push({
      key: `${path}  ${trimmed}`,
      message: `${path}:${index + 1}  asserts a token is present in source text and does not strip comments: ${trimmed.slice(0, 120)}`,
    });
  });
}

/**
 * THE SCRIPT GUARDS: everything under `scripts/` that is not the suite and not a library.
 *
 * A script asserts a different way from a test, so it needs its own reader rather than a looser
 * regular expression over the test idiom. The shape is: a path or a path list that names code, the
 * identifiers bound to reads of those paths (and to slices of them), and then a negated subject test
 * on one of those identifiers inside a condition or a failure path. Anything else - an `.includes()`
 * over an array of hrefs, a `.test()` on a parsed record - is not an assertion about source text and
 * does not belong in the baseline, because an entry nobody can remove is a permanent exemption.
 */
const SCRIPTS_DIR = "scripts";
const SELF_PATH = "scripts/tests/source-text-guards-strip-comments.test.mjs";
/** A file that calls the stripper has adopted the rule; that is the only way out of this list. */
const ADOPTS_STRIPPER = /stripComments\s*\(|stripSqlComments\s*\(/;
/**
 * A path that names code rather than data, a document or a workflow.
 *
 * The data extension matters: `src/features/videos/data/background-store.json` sits under `src/`
 * and is not source, and treating it as source made a text-normalisation check in
 * `scripts/jobs/template-video-automation.ts` look like an assertion about code.
 */

/** The identifiers in a script that hold source text: path roots, their loop variables, and slices. */
function sourceIdentifiers(source) {
  const identifiers = new Set();
  const roots = new Set();
  for (const match of source.matchAll(/(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*([^;\n]*(?:\n[^;\n]*)*?);/g)) {
    if (namesCode(match[2])) roots.add(match[1]);
  }
  for (const match of source.matchAll(/for\s*\(\s*const\s+([A-Za-z_$][\w$]*)\s+of\s+(?:walk\()?([A-Za-z_$][\w$]*)/g)) {
    if (roots.has(match[2])) roots.add(match[1]);
  }
  for (const match of source.matchAll(/const\s+([A-Za-z_$][\w$]*)\s*=\s*([^;\n]*(?:\n[^;\n]*)*?);/g)) {
    const rhs = match[2];
    const reads = /readFileSync\(|readFile\(|\bread\w*\(/.test(rhs);
    if (reads && (namesCode(rhs) || [...roots].some((id) => new RegExp(`\\b${id}\\b`).test(rhs)))) {
      identifiers.add(match[1]);
    }
  }
  for (let pass = 0; pass < 3; pass++) {
    for (const match of source.matchAll(/const\s+([A-Za-z_$][\w$]*)\s*=\s*([^;\n]*(?:\n[^;\n]*)*?);/g)) {
      if ([...identifiers].some((id) => new RegExp(`\\b${id}\\b`).test(match[2]))) identifiers.add(match[1]);
    }
  }
  return identifiers;
}

/** Line numbers of the script's assertions that a comment could satisfy. */
function sourceAssertionLines(source) {
  const identifiers = sourceIdentifiers(source);
  if (!identifiers.size) return [];
  const lines = source.split("\n");
  const hits = [];
  let conditionDepth = 0;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const opensCondition = /^\s*if\s*\(/.test(line);
    if (opensCondition) conditionDepth = (line.match(/\(/g) || []).length - (line.match(/\)/g) || []).length;
    else if (conditionDepth > 0) conditionDepth += (line.match(/\(/g) || []).length - (line.match(/\)/g) || []).length;
    const inCondition = opensCondition || conditionDepth > 0;
    const failing = /fail\s*\(|\b(?:failures|problems|errors|violations)\.push\(|assert\.|throw new Error/.test(line);
    const negated = [...line.matchAll(/!\s*([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*\.(?:includes|test|match)\(/g)]
      .map((match) => match[1].split(".")[0])
      .some((id) => identifiers.has(id));
    const positive = [...line.matchAll(/([A-Za-z_$][\w$]*)\s*\.(?:includes|test|match)\(/g)]
      .map((match) => match[1])
      .some((id) => identifiers.has(id));
    const asserted = /assert\.(ok|match)\(/.test(line) && positive;
    if ((negated && (inCondition || failing)) || asserted) hits.push(index + 1);
    if (conditionDepth < 0) conditionDepth = 0;
  }
  return hits;
}

const scriptFiles = [];
(function collect(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name).split("\\").join("/");
    if (entry.isDirectory()) {
      if (path === "scripts/lib" || path === "scripts/tests" || entry.name === "node_modules") continue;
      collect(path);
      continue;
    }
    if (!/\.(mjs|ts)$/.test(entry.name) || path === SELF_PATH) continue;
    scriptFiles.push(path);
  }
})(SCRIPTS_DIR);

for (const path of scriptFiles.sort()) {
  const source = readFileSync(path, "utf8");
  if (ADOPTS_STRIPPER.test(source)) continue;
  for (const match of source.matchAll(MIGRATION_PATH)) {
    const before = source.slice(Math.max(0, match.index - 200), match.index);
    if (before.includes(SQL_WRAPPER)) continue;
    const line = source.slice(0, match.index).split("\n").length;
    offenders.push({
      key: `${path}  migration read: ${match[2]}`,
      message: `${path}:${line}  reads ${match[2]} without stripSqlComments, so a -- comment can stand in for the statement`,
    });
  }
  const hits = sourceAssertionLines(source);
  if (!hits.length) continue;
  const first = source.split("\n")[hits[0] - 1].trim().slice(0, 120);
  offenders.push({
    key: `${path}  ${hits.length} source assertion(s) read raw`,
    message: `${path}  asserts ${hits.length} token(s) are present in source text it read without stripping comments, first at line ${hits[0]}: ${first}`,
  });
}

if (process.argv.includes("--write-baseline")) {
  writeFileSync(BASELINE_PATH, JSON.stringify([...new Set(offenders.map((o) => o.key))].sort(), null, 2) + "\n");
  console.log(`recorded ${offenders.length} offender(s) in ${BASELINE_PATH}`);
  process.exit(0);
}

let baseline = [];
try {
  baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
} catch {
  baseline = [];
}
const known = new Set(baseline);
const offenderKeys = new Set(offenders.map((o) => o.key));
const added = offenders.filter((o) => !known.has(o.key));
const fixed = baseline.filter((key) => !offenderKeys.has(key));

const offenderFiles = new Set(offenders.map((o) => o.key.split("  ")[0]));
const outsideSuite = new Set(offenders.map((o) => o.key.split("  ")[0]).filter((path) => !path.startsWith(TESTS_DIR + "/")));
const summary = `source-text guards ratchet: ${offenders.length} recorded of ${offenderFiles.size} file(s) - ${outsideSuite.size} of those outside the suite - ${fixed.length} fixed since the baseline`;
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + "\n");

// Print the whole class before failing, as plain lines rather than an object diff.
//
// The assertion below already carried every added offender in its message, but Node renders a
// deepEqual failure as a diff of two arrays of objects: one entry per line, wrapped in braces and
// backticks, with the message field repeated underneath. The list is there and it is unreadable, so
// the first reader greps it, sees one file, fixes that file, re-runs, and meets the next one - four
// times, while the class was always bigger. A guard that says "this class is red" has to show the
// class. The reason is not tidiness: a report that looks complete and is not is the defect this
// suite exists to catch, one layer up.
if (added.length > 0) {
  const lines = added.map((o) => `  ${o.message}`);
  console.error(`${added.length} new offender(s): a guard that matches source text without stripping comments can be satisfied by writing about the thing instead of doing it.`);
  for (const line of lines) console.error(line);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${added.length} new source-text offender(s):\n\n${lines.join("\n")}\n`);
  }
}
if (fixed.length > 0) {
  console.error(`${fixed.length} recorded offender(s) no longer offend. Remove them from ${BASELINE_PATH} in the change that fixed them, not on their own to make this pass:`);
  for (const key of fixed) console.error(`  ${key}`);
}
assert.equal(
  added.length,
  0,
  "a guard that matches source text without stripping comments can be satisfied by writing about the thing instead of doing it (listed above)",
);
assert.equal(
  fixed.length,
  0,
  `${fixed.length} recorded offender(s) no longer offend (listed above). Remove them from ${BASELINE_PATH} in the change that fixed them, not on their own to make this pass.`,
);

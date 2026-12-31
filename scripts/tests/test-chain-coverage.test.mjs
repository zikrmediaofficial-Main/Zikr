import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { plan, SKIP } from "../run-tests.mjs";

/**
 * The suite is discovered from scripts/tests, so adding a test is adding a file. This guard is
 * what keeps that honest, and it is written as a rule rather than a shape:
 *
 *   - it does not know how many tests there are, and it does not list them;
 *   - it asks whether every test file on disk is accounted for, so a new file is either run or
 *     skipped with a reason, and a test cannot be forgotten by not being added to a list.
 *
 * The shape-versus-rule lesson, in one place: a count, a literal array of names, or an import of
 * a component, all break when the thing they describe grows, and all of them fail in a way that
 * looks like the code is wrong. Assert the rule instead.
 */

const root = new URL("../..", import.meta.url).pathname;
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

// One command. If this line goes back to an enumerated chain, the conflicts come back with it.
assert.equal(
  pkg.scripts.test,
  "node scripts/run-tests.mjs",
  "the test script must stay a single runner, not a chain of individual entries",
);

const dir = join(root, "scripts/tests");
const onDisk = readdirSync(dir).filter(
  (name) => /\.test\.(ts|mjs)$/.test(name) || /_test\.py$/.test(name),
);
const planned = new Set(
  plan()
    .flatMap((entry) => entry.args)
    .filter((arg) => typeof arg === "string" && arg.startsWith("scripts/tests/"))
    .map((arg) => arg.slice("scripts/tests/".length)),
);

// The corpus gates are not test files, so the rule above cannot see them. They are the checks that
// guard the narrative corpus, and until 2026-12-31 every one of them was run by hand: five checkers
// on disk, none in the suite, and a quote checker blind to every English body passed every gate for
// weeks. A verify script that is not in CHECKS is a guard that passes by not running, so the list is
// asserted here rather than remembered.
const CORPUS_GATES = [
  "node scripts/verify-corpus-quotes.mjs",
  "node scripts/verify-corpus-citations.mjs",
  "node scripts/verify-lessons-quotations.mjs",
  "node scripts/validate-narrative-corpus.mjs",
  "node scripts/verify-english-quotes.mjs",
];
const plannedCommands = new Set(plan().map((entry) => entry.label));
const unwired = CORPUS_GATES.filter((gate) => !plannedCommands.has(gate));
assert.deepEqual(
  unwired,
  [],
  `corpus gates on disk that the suite would not run: ${unwired.join(", ")}`,
);

const unaccounted = onDisk.filter((name) => !planned.has(name) && !(name in SKIP));
assert.deepEqual(
  unaccounted,
  [],
  `these test files are neither run nor skipped with a reason: ${unaccounted.join(", ")}`,
);

for (const [name, reason] of Object.entries(SKIP)) {
  assert.ok(reason && String(reason).trim(), `${name} is skipped without a reason`);
  assert.ok(existsSync(join(dir, name)), `${name} is skipped but does not exist`);
}

// A skip is a decision to run the file SOMEWHERE ELSE, not a decision to stop running it. So every
// skipped file must still be named by a workflow, and the reason must name that workflow - otherwise
// "skipped" quietly becomes "never run", which is the failure the discovery above exists to prevent.
const workflowDir = join(root, ".github/workflows");
const workflows = readdirSync(workflowDir).filter((file) => file.endsWith(".yml"));
for (const [name, reason] of Object.entries(SKIP)) {
  const runners = workflows.filter((file) => readFileSync(join(workflowDir, file), "utf8").includes(name));
  assert.ok(
    runners.length > 0,
    `${name} is skipped in the suite and no workflow runs it; a skip must move a test, not delete it`,
  );
  assert.ok(
    runners.some((file) => String(reason).includes(file)),
    `${name} is skipped, and its reason does not name the workflow that runs it (${runners.join(", ")})`,
  );
}

const missing = [...planned].filter((name) => !existsSync(join(dir, name)));
assert.deepEqual(missing, [], `the plan runs files that do not exist: ${missing.join(", ")}`);

const labels = plan().map((entry) => entry.label);
assert.equal(new Set(labels).size, labels.length, "the plan runs something twice");

// The rules above compare the plan against the files the runner's own two patterns match. That
// is a closed loop: a test-shaped file the pattern does not match is invisible to both sides, so
// the guard would report coverage it never measured. This rule closes it from outside - it looks
// for test-shaped names anywhere under scripts/ and asks whether anything runs them, whatever
// their extension and wherever they sit.
//
// Both cases were empty on 2026-12-15 (0 spec-style files, 0 test files in a subdirectory). That
// is the cheapest moment to add the rule: a latent hole closed while it is empty costs nothing,
// and closed later it costs an argument about whether the files matter.
const TEST_SHAPED =
  /(\.test\.(ts|tsx|mjs|js|cjs|mts|cts)|\.spec\.(ts|tsx|mjs|js|cjs|mts|cts)|_test\.py|_spec\.py)$/;

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : walk(path);
    return TEST_SHAPED.test(entry.name) ? [path] : [];
  });
}

const runNowhere = walk(join(root, "scripts")).filter((path) => {
  const relativePath = path.slice(root.length).replace(/^\//, "");
  const inTestsDir = relativePath.startsWith("scripts/tests/");
  const name = relativePath.slice("scripts/tests/".length);
  if (inTestsDir && !name.includes("/")) return !planned.has(name) && !(name in SKIP);
  // Outside the directory the runner reads, nothing plans it at all.
  return true;
});

assert.deepEqual(
  runNowhere,
  [],
  `these look like tests and nothing runs them: ${runNowhere.join(", ")}`,
);

console.log(
  `test-chain-coverage: ${onDisk.length} test files on disk, ${planned.size} run, ${Object.keys(SKIP).length} skipped with a reason`,
);

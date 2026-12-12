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

const missing = [...planned].filter((name) => !existsSync(join(dir, name)));
assert.deepEqual(missing, [], `the plan runs files that do not exist: ${missing.join(", ")}`);

const labels = plan().map((entry) => entry.label);
assert.equal(new Set(labels).size, labels.length, "the plan runs something twice");

console.log(
  `test-chain-coverage: ${onDisk.length} test files on disk, ${planned.size} run, ${Object.keys(SKIP).length} skipped with a reason`,
);

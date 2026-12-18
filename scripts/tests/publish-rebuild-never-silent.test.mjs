import assert from "node:assert/strict";
import { describeInvocation } from "../ci/rebuild-after-publish.mjs";

/**
 * A step that fails without saying why.
 *
 * Run 50378843348, job publish, step 9 "Rebuild the site when this run published something", on main
 * at 20:10Z: the job ended red and the log carried no ::error anywhere. Every failure path inside the
 * script prints one, so the exit came from somewhere the script does not report - and the two ways
 * that happens are a script that never ran, and an exit nobody wrote a sentence for.
 *
 * These assertions cover the first: the invocation test, which used to compare strings and would call
 * a differently-resolved path "not me", leaving main() unrun and the step to fail or pass silently.
 */

const self = new URL("../ci/rebuild-after-publish.mjs", import.meta.url).href;

// The ordinary case: argv[1] is this file, given as an absolute path.
assert.deepEqual(describeInvocation(new URL(self).pathname, self), { runs: true, reason: "argv matches the module url" });

// A relative path resolves to the same file and must still run. This is how a runner that passes
// "scripts/ci/rebuild-after-publish.mjs" from the repository root invokes it.
const { relative: toRelative } = await import("node:path");
const relative = toRelative(process.cwd(), new URL(self).pathname);
const resolved = describeInvocation(relative, self);
assert.equal(resolved.runs, true, "a relative argv[1] still runs the script");

// Another file is not this script, and it says which one it found.
const other = describeInvocation("/bin/true", self);
assert.equal(other.runs, false);
assert.match(other.reason, /resolves to/);

// No argument at all is not this script either.
assert.deepEqual(describeInvocation(undefined, self), { runs: false, reason: "no script argument" });

// A path that does not exist is a reason, not a crash.
const missing = describeInvocation("/nonexistent/rebuild-after-publish.mjs", self);
assert.equal(missing.runs, false);
assert.match(missing.reason, /could not be resolved/);

console.log("publish rebuild never silent: the invocation test names its answer instead of failing quietly");

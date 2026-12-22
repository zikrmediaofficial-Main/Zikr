import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * A load check that can wait for ever is the instrument that cannot tell its own failure from the
 * world's answer.
 *
 * On 2026-12-20 the post-deploy load check sat on one route for over two hours: no error, no
 * measurement, no exit. The settle loop was bounded and the fetch path carried a timeout, but every
 * DevTools command was awaited bare - so a Chrome that stopped answering held the whole check, and
 * with it the serialised deploy queue.
 *
 * These assertions keep the ceiling on the instrument rather than on the site: a command that does
 * not answer fails in seconds and names the route it was measuring.
 */

const source = readFileSync("scripts/load-check.mjs", "utf8");

// 1. The ceiling exists, and it is configurable so a slow runner can raise it deliberately.
assert.match(source, /const CDP_TIMEOUT_MS = Number\(process\.env\.LOAD_CHECK_CDP_TIMEOUT_MS \|\| 20_000\)/,
  "the CDP ceiling exists and can be raised on purpose");

// 2. The two commands that can wait on a browser which has stopped answering are both bounded.
assert.match(source, /withTimeout\(tab\.cdp\.send\("Runtime\.evaluate"/,
  "the document-state read is bounded");
assert.match(source, /withTimeout\(tab\.cdp\.send\("Page\.navigate", \{ url \}\), CDP_TIMEOUT_MS/,
  "the navigation is bounded");

// 3. A navigation that never answers is recorded against the route, not swallowed - the difference
//    between "this route timed out" and "the check hung".
assert.match(source, /if \(navigation\) \{\s*\n\s*console\.error\(`load check: \$\{url\} - \$\{navigation\.message\}`\);/,
  "a navigation failure names the route");

// 4. The settle loop keeps its own bound: the ceiling must not become the only one.
assert.match(source, /Date\.now\(\) - started > CHALLENGE_SETTLE_MS\) break;/,
  "the settle loop is still bounded by its own budget");

console.log("Load check CDP timeout passed: the instrument fails in seconds and names the route.");

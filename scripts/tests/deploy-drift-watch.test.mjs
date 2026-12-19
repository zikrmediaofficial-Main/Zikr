import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The drift check used to dispatch the deploy. That cannot work with the workflow token (403), and it
// was the wrong design anyway while the owner holds the push trigger: a health check is not a second
// answer to when production moves. It now reports, and a known-behind state is green.
const script = readFileSync("scripts/ci/deploy-drift-watch.mjs", "utf8");

assert.doesNotMatch(script, /\/dispatches/, "the drift check must never dispatch a deploy");
assert.doesNotMatch(script, /DISPATCHED/, "the drift check must not report a dispatch it did not make");
assert.match(script, /compare\/\$\{served\}\.\.\.\$\{head\}/, "it reports how far behind by compare, not by hand");
assert.match(script, /Deploys are held by the owner, so this is a\s*`?/, "the report says why behind is expected");
assert.match(script, /production is .* behind.* main/, "the line names both commits");
assert.match(script, /::warning::\[deploy-drift\] could not judge/, "an unknown is said out loud rather than passing");
assert.doesNotMatch(script, /process\.exit\(1\)/, "a known drift is not a failure - the probe step owns site-down");

console.log("deploy-drift-watch: ok (reports the drift, never dispatches, and an unknown is not a pass)");

// The edge-guard script must refuse to run when the zone has moved on without it.
//
// On 2026-12-19 the zone's custom ruleset gained an exemption for /sw.js and the script it imports,
// applied by hand because the bot rules were blocking our own smoke runs from installing the service
// worker. The script owns its rules by description prefix and REPLACES every one of them, so running
// it would have quietly undone that fix - and it would have printed "5 existing rule(s) -> 4 after"
// while doing it, which reads like a successful run.
//
// So the comparison is the guard, and it is a pure function: what the zone runs, against what the
// script would write, rule by rule.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ruleDifferences,
  mergeRules,
  scriptedClientChallengeRule,
  scraperChallengeRule,
  pageRateLimitRule,
} from "../apply-edge-traffic-guards.mjs";

const rule = (expression, action = "block", description = "zikr-edge-traffic-guard: x") => ({
  action,
  expression,
  description,
});

// Nothing to say when nothing differs.
assert.deepEqual(ruleDifferences([], []), [], "two empty sets agree");
const same = [rule("(a)"), rule("(b)")];
assert.deepEqual(ruleDifferences(same, same), [], "identical rule sets agree");

// The real shape of the 19 December drift: the live rule carries an extra clause the script does
// not know about, in the same position and with the same action.
const liveWithExemption = [
  rule('(http.user_agent contains "HeadlessChrome") and not (http.request.uri.path eq "/sw.js")'),
];
const scriptWouldWrite = [rule('(http.user_agent contains "HeadlessChrome")')];
const drift = ruleDifferences(liveWithExemption, scriptWouldWrite);
assert.equal(drift.length, 1, "an extra clause in the live rule is a difference");
assert.match(drift[0], /\/sw\.js/, "the difference shows what the zone has");
assert.match(drift[0], /script:/, "the difference shows what the script would write");

// A rule the script would drop is a difference too - it is the one that would be lost.
assert.equal(
  ruleDifferences([rule("(a)"), rule("(b)")], [rule("(a)")]).length,
  1,
  "a live rule the script would not write is a difference",
);
assert.equal(
  ruleDifferences([rule("(a)")], [rule("(a)"), rule("(b)")]).length,
  1,
  "a rule the script would add is a difference",
);

// An action change alone is a difference: a challenge becoming a block is not cosmetic.
assert.equal(
  ruleDifferences([rule("(a)", "managed_challenge")], [rule("(a)", "block")]).length,
  1,
  "an action change is a difference",
);

// And the script's own rule builders merge cleanly with themselves, so a fresh zone still applies.
const built = [scraperChallengeRule(), scriptedClientChallengeRule(), pageRateLimitRule()];
assert.deepEqual(
  ruleDifferences(mergeRules([], built), mergeRules([], built)),
  [],
  "the rules the script builds compare equal to themselves",
);

// The guard is wired into the apply path and sits before the write.
const source = readFileSync("scripts/apply-edge-traffic-guards.mjs", "utf8");
const applyIndex = source.indexOf('if (mode === "apply")');
const putIndex = source.indexOf('method: "PUT"');
assert.ok(applyIndex > -1 && putIndex > -1 && applyIndex < putIndex, "the comparison must run before any PUT");
assert.ok(source.includes("ruleDifferences(existing, rules)"), "the apply path must call the comparison");
assert.ok(source.includes("Nothing was written."), "the refusal must say that nothing was written");
assert.ok(
  !source.includes("--force"),
  "there must be no flag that skips the comparison: a script that cannot run when it is stale is the point",
);

console.log("edge-guard: the script refuses to overwrite a zone that has moved on without it");

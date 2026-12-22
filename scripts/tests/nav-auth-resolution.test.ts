/**
 * The header must not hold its unknown state forever.
 *
 * On 2026-12-14 the English header rendered a pulsing placeholder and no sign-in control:
 * measured in one session, /en held one `span.animate-pulse` and zero auth links 2.5s after
 * load and again after a full load, while /ar resolved to `/auth/login?next=%2Fsearch` in the
 * same browser with the same cookies. No console error on either. A signed-out reader on the
 * English site had no way in.
 *
 * The rule is that "unknown" is bounded. These assertions are the rule:
 *   - a live wait may show a skeleton;
 *   - a wait that hit its bound renders the sign-in control, exactly like a resolved
 *     signed-out visitor;
 *   - the two are never the same state in code, so the log can name which one happened.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { NAV_AUTH_RESOLUTION_BOUND_MS, navAuthView } from "../../src/components/layout/nav-auth-view";

// 1. A live wait is the only thing that gets a skeleton.
assert.equal(
  navAuthView({ user: undefined, resolution: "pending" }),
  "skeleton",
  "a live session read may hold the slot",
);

// 2. The bound firing renders the sign-in control. This is the defect: the English header
//    stayed at "pending" for the life of the page and showed nothing a reader could use.
assert.equal(
  navAuthView({ user: undefined, resolution: "unresolved" }),
  "sign-in",
  "a read that hit its bound must render the sign-in control, not a skeleton",
);

// 3. A resolved signed-out visitor gets the same control, and a signed-in one gets the account.
assert.equal(navAuthView({ user: null, resolution: "signed-out" }), "sign-in", "a resolved signed-out visitor gets the control");
assert.equal(navAuthView({ user: { id: "u1" }, resolution: "signed-in" }), "account", "a signed-in visitor gets the account controls");
// A user that arrived before the flag caught up is still an account: the session is the fact.
assert.equal(navAuthView({ user: { id: "u1" }, resolution: "pending" }), "account", "an arrived session is an account whatever the flag says");

// 4. The unresolved state is distinguishable from the resolved one, in the type and in the log.
const resolutionType = stripComments(readFileSync("src/components/layout/nav-auth-view.ts", "utf8"));
assert.match(resolutionType, /"pending" \| "signed-in" \| "signed-out" \| "unresolved"/, "the four states must stay distinct in the type");
const provider = stripComments(readFileSync("src/components/layout/auth-state-provider.tsx", "utf8"));
assert.match(provider, /state: unresolved, not signed-out/, "the bound must log which state it produced, so the next occurrence is not silent");
assert.match(provider, /stage/, "the bound must name the stage that stalled");
assert.ok(NAV_AUTH_RESOLUTION_BOUND_MS > 0 && NAV_AUTH_RESOLUTION_BOUND_MS <= 10_000, "the bound must be a real, short wait");

// 5. Both consumers read the one rule. The drawer reads the same provider, so a fix in the
//    header alone would leave the drawer holding its own unknown state.
for (const file of ["src/components/layout/auth-nav-actions.tsx", "src/components/layout/mobile-nav.tsx"]) {
  const source = readFileSync(file, "utf8");
  assert.match(source, /navAuthView\(\{ user, resolution \}\)/, `${file} must render through the shared rule`);
  assert.doesNotMatch(source, /user === undefined/, `${file} must not decide "unknown" on its own`);
}

console.log("Nav auth resolution checks passed: a live wait may show a skeleton, the bound renders the sign-in control, and the two states stay distinguishable.");

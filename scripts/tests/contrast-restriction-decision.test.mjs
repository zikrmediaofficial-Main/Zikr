import assert from "node:assert/strict";

import {
  decideContrastOutcome,
  probeRestriction,
} from "../lib/restriction-cause.mjs";

/**
 * A deploy must not roll back because the data layer is restricted, and must roll back for a real
 * regression whatever the data layer is doing.
 *
 * On 2026-12-22 the 9fad6c9d deploy rolled both Workers back at 18:41 for exactly the wrong reason:
 * the sweep could not read two of eight pages while Supabase answered 402, the verdict was fail on
 * unread pages, and the rollback step - correctly - fired on that failure. These assertions pin the
 * two branches so the fix cannot quietly become "skip the contrast whenever it is inconvenient".
 */

const restricted = (status = 402) => ({
  restricted: status === 402,
  status,
  endpoint: "https://example.supabase.co/rest/v1/site_settings?select=key&limit=1",
  detail: "Service for this project is restricted",
});

// 1. The probe reads the status, and only 402 means restricted.
{
  const ok = await probeRestriction({ url: "https://example.supabase.co", key: "k", fetchImpl: async () => ({ status: 200, text: async () => "[]" }) });
  assert.equal(ok.restricted, false);
  const restrictedProbe = await probeRestriction({ url: "https://example.supabase.co", key: "k", fetchImpl: async () => ({ status: 402, text: async () => "restricted" }) });
  assert.equal(restrictedProbe.restricted, true);
  assert.match(restrictedProbe.endpoint, /\/rest\/v1\/site_settings/);
}

// 2. A probe that cannot answer is NOT a licence to skip: an unreachable data layer is not 402.
{
  const dead = await probeRestriction({ url: "https://example.supabase.co", fetchImpl: async () => { throw new Error("ECONNREFUSED"); } });
  assert.equal(dead.restricted, false);
  const decision = decideContrastOutcome({ report: { verdict: { kind: "unmeasured" } }, failures: 0, restriction: dead });
  assert.equal(decision.action, "fail", "a net that failed for an unknown reason must still fail the deploy");
}

// 3. THE BRANCH THIS EXISTS FOR: nothing read was worse, and the data layer answers 402 -> skip,
//    with the status and the endpoint named so the annotation is not a shrug.
{
  const decision = decideContrastOutcome({ report: { verdict: { kind: "fail" } }, failures: 0, restriction: restricted() });
  assert.equal(decision.action, "skip");
  assert.match(decision.reason, /answered 402/);
  assert.match(decision.reason, /rest\/v1\/site_settings/);
}

// 4. THE BRANCH THAT MUST NEVER SOFTEN: a page was read and is worse. The restriction does not
//    excuse a measured regression.
{
  const decision = decideContrastOutcome({ report: { verdict: { kind: "fail" } }, failures: 3, restriction: restricted() });
  assert.equal(decision.action, "fail", "3 failing elements is a regression even during an outage");
  assert.match(decision.reason, /3 failing element/);
}

// 5. A pass is a pass.
{
  const decision = decideContrastOutcome({ report: { verdict: { kind: "pass" } }, failures: 0, restriction: restricted() });
  assert.equal(decision.action, "pass");
}

// 6. Unmeasured with no failures and no restriction is still a failed net.
{
  const decision = decideContrastOutcome({ report: { verdict: { kind: "unmeasured" } }, failures: 0, restriction: restricted(200) });
  assert.equal(decision.action, "fail");
  assert.match(decision.reason, /did not answer 402/);
}

console.log("contrast restriction decision: skips only when nothing read was worse and the data layer answers 402, and fails on any measured regression");

/**
 * Which environment the process is serving, and why the signal changed.
 *
 * VERCEL_ENV was the only signal for years. The app runs on Cloudflare Workers now, where it is
 * never set, so every branch that asked "is this production?" answered no in production. NODE_ENV
 * is the fallback, and the runtime marker is what keeps a local `next start` out of production.
 *
 * The runtime is a parameter rather than a global read so both branches are provable here without
 * faking a global. That is the point of the signature, not a testing convenience bolted on after.
 */
import assert from "node:assert/strict";
import {
  deploymentEnvironment,
  isProductionDeployment,
  type RuntimeMarker,
} from "../../src/lib/deployment-environment";

const cases: Array<{ name: string; env: Record<string, string | undefined>; runtime: RuntimeMarker; expected: string }> = [
  {
    name: "the deployed Worker is production",
    env: { NODE_ENV: "production" },
    runtime: "cloudflare-workers",
    expected: "production",
  },
  {
    name: "a local next start is not production, even though NODE_ENV says so",
    env: { NODE_ENV: "production" },
    runtime: "node",
    expected: "development",
  },
  {
    name: "an explicit VERCEL_ENV production still wins",
    env: { VERCEL_ENV: "production", NODE_ENV: "development" },
    runtime: "vercel",
    expected: "production",
  },
  {
    name: "an explicit VERCEL_ENV preview still wins",
    env: { VERCEL_ENV: "preview", NODE_ENV: "production" },
    runtime: "vercel",
    expected: "preview",
  },
  {
    name: "nothing set is development",
    env: {},
    runtime: "node",
    expected: "development",
  },
  {
    name: "a Worker with no NODE_ENV is development rather than an assumption",
    env: {},
    runtime: "cloudflare-workers",
    expected: "development",
  },
];

for (const testCase of cases) {
  assert.equal(
    deploymentEnvironment(testCase.env, testCase.runtime),
    testCase.expected,
    testCase.name,
  );
}

assert.equal(
  isProductionDeployment({ NODE_ENV: "production" }, "cloudflare-workers"),
  true,
  "the deployed Worker must read as production",
);
assert.equal(
  isProductionDeployment({ NODE_ENV: "production" }, "node"),
  false,
  "a local production build must not read as production",
);
assert.equal(
  isProductionDeployment({ VERCEL_ENV: "preview", NODE_ENV: "production" }, "vercel"),
  false,
  "a preview deployment must never read as production",
);

console.log("deployment-environment: the Worker is production, a local build is not, VERCEL_ENV wins when set");

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { parse } from "yaml";

// The invariant: a step that calls wrangler must be able to authenticate.
//
// On 2026-12-16 the post-deploy load check read the live Worker versions with
// `npx wrangler deployments status` on a step with no CLOUDFLARE_API_TOKEN. wrangler returned no
// versions, the check reported "cannot pin: expected <sha> (pub + adm), read <sha> ( + )", and a
// missing credential was reported as a deploy that could not be judged. The token may come from the
// step or from its job; what it must not do is come from nowhere.

const DIR = ".github/workflows";
// An invocation, not the word: `node scripts/worker-startup-report.mjs /tmp/wrangler-deploy.log`
// reads a log and needs no credential, and matching the bare word reported it.
const CALLS_WRANGLER = /(^|[\s;&|(])(npx\s+)?wrangler\s+(deploy|deployments|versions|rollback|secret|tail|whoami|dev|types)\b/m;
const HAS_TOKEN = (env) => Boolean(env && (env.CLOUDFLARE_API_TOKEN || env.CF_API_TOKEN));

const offenders = [];
let stepsChecked = 0;

for (const name of readdirSync(DIR).filter((file) => file.endsWith(".yml") || file.endsWith(".yaml"))) {
  const path = `${DIR}/${name}`;
  let workflow;
  try {
    workflow = parse(readFileSync(path, "utf8"));
  } catch {
    continue;
  }
  for (const [jobName, job] of Object.entries(workflow.jobs ?? {})) {
    for (const step of job.steps ?? []) {
      if (typeof step.run !== "string") continue;
      // Two ways a step needs the token: it calls wrangler, or it reads the variable itself. The
      // second is how the deploy's "Assert the public worker serves this commit" step died on
      // 09b31e0d with "CLOUDFLARE_API_TOKEN: unbound variable" after a merge dropped its env.
      const callsWrangler = CALLS_WRANGLER.test(step.run);
      const readsToken = /\$\{?CLOUDFLARE_(API_TOKEN|ACCOUNT_ID)/.test(step.run);
      if (!callsWrangler && !readsToken) continue;
      stepsChecked += 1;
      if (!HAS_TOKEN(step.env) && !HAS_TOKEN(job.env)) {
        offenders.push(`${path} :: ${jobName} :: ${step.name ?? "(unnamed step)"}`);
      }
    }
  }
}

assert.ok(stepsChecked > 0, "no wrangler steps were read, so this check would prove nothing");
assert.deepEqual(offenders, [], `steps that call wrangler without a Cloudflare token:\n${offenders.join("\n")}`);
console.log(`Wrangler credential check passed: ${stepsChecked} wrangler steps read, all carry a token.`);

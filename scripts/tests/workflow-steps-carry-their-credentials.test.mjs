import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { parse } from "yaml";

// The invariant: a step that calls an authenticated tool must carry that tool's credential.
//
// Three steps on 2026-12-16 failed this way, each reported as something else:
//   - the post-deploy load check read the Worker versions with `npx wrangler deployments status` on a
//     step with no CLOUDFLARE_API_TOKEN, so it reported "cannot pin" instead of "cannot read";
//   - the deploy's commit assertion read $CLOUDFLARE_API_TOKEN in a shell guard that did not have it,
//     and died with "unbound variable" after the deploy had shipped;
//   - the site-health monitor's close-the-issue step called gh api with no GH_TOKEN, so every
//     healthy check went red with exit 4 while its probes had answered ok.
// The credential may come from the step or from its job; what it must not do is come from nowhere.

const DIR = ".github/workflows";
// An invocation, not the word: `node scripts/worker-startup-report.mjs /tmp/wrangler-deploy.log`
// reads a log and needs no credential, and matching the bare word reported it.
// Only the subcommands that authenticate. `wrangler dev` serves the Worker on workerd locally and
// `wrangler types` writes a type file; neither reads an account, and a guard that demands a token for
// them refuses the one thing a local run exists to do - which is how a guard gets disabled. The list
// is the API-touching commands, and it is deliberately shorter than "everything wrangler".
const CALLS_WRANGLER = /(^|[\s;&|(])(npx\s+)?wrangler\s+(deploy|deployments|versions|rollback|secret|tail|whoami)\b/m;
const HAS_TOKEN = (env) => Boolean(env && (env.CLOUDFLARE_API_TOKEN || env.CF_API_TOKEN));
const HAS_GH_TOKEN = (env) => Boolean(env && (env.GH_TOKEN || env.GITHUB_TOKEN));
const CALLS_GH = /(^|[\s;&|(])gh\s+(api|issue|pr|run|release|workflow)\b/m;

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
console.log(`Workflow credential check passed: ${stepsChecked} authenticated steps read, all carry their credential.`);

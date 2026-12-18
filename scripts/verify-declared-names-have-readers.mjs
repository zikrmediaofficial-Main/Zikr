#!/usr/bin/env node
/**
 * Every name a repository declares as a guarantee must have a reader.
 *
 * The class: a name that reads like something is enforced and executes nothing. Three found by hand
 * in two days - a guard-proof job gated on a condition no run ever met, a `--require-fresh` flag the
 * script never read, and `EXPECTED_WORKER_NAME` set on a release job that hard-coded the same value a
 * second time - and one found by survey. So this freezes the state of the four places where a name is
 * declared and something else has to read it:
 *
 *   1. environment variables a workflow sets, in job and step `env:` maps;
 *   2. workflow inputs, declared under workflow_dispatch or workflow_call;
 *   3. job outputs, declared under jobs.<job>.outputs;
 *   4. the runtime variables in src/lib/secrets/secret-registry.ts, which says of itself that it is
 *      every variable the app reads.
 *
 * A reader can be a workflow, not only a source file. The first version of this check searched source
 * files alone and reported NETLIFY_AUTH_TOKEN and NETLIFY_SITE_ID as unread; deploy-netlify.yml reads
 * both. The check was wrong, not the registry. That is why every surface here searches the whole
 * tracked tree and treats a shell reference ($NAME, ${NAME:-x}), a workflow expression (${{ env.NAME }})
 * and a `needs.<job>.outputs.<name>` reference as readers.
 *
 * It fails closed: a surface that cannot be read, or that yields no entries at all, exits non-zero
 * saying it verified nothing. A check that passes because it did not run is the defect it looks for.
 *
 * Known and allowed, with the reason, because an allowlist without reasons is a silencer:
 *   ZIKR_FIXTURE_EMPTY_CATALOG - its reader exists only inside .github/fixtures/force-empty-quran-catalog.patch,
 *   which prerender-guard-broken-build.yml applies at run time. The tracked source never names it.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const ROOT = process.cwd();
const WORKFLOWS = join(ROOT, ".github/workflows");
const REGISTRY = "src/lib/secrets/secret-registry.ts";
const ALLOWED = new Map([
  ["GH_REPO", "read by the gh CLI, not by our code: the step opens an issue with gh, which reads GH_REPO itself"],
  // Temporary, and it comes out the moment #989 merges: that PR makes the release step read the job's
  // own EXPECTED_WORKER_NAME instead of hard-coding the name a second time. Left in place only so this
  // check can be green on its own branch while that one is in flight.
  ["EXPECTED_WORKER_NAME", "unread on main today; #989 makes it the single source of the Worker name"],
]);

const tracked = execFileSync("git", ["ls-files"], { encoding: "utf8", cwd: ROOT }).split("\n").filter(Boolean);

// A workflow that does not parse is not a surface this check can read. Say that, rather than dying with
// a stack trace that reads like a bug in the check.
function parseWorkflow(rel) {
  try {
    return parse(textOf(rel));
  } catch (error) {
    console.error(`::error::declared-name check: ${rel} does not parse (${String(error.message).split("\n")[0]}), so this surface verified nothing.`);
    process.exit(1);
  }
}
const TEXT = /\.(mjs|cjs|js|ts|tsx|py|sh|json|toml|ya?ml|md|txt|patch)$/;
const texts = new Map();
const textOf = (path) => {
  if (!texts.has(path)) {
    try { texts.set(path, readFileSync(join(ROOT, path), "utf8")); } catch { texts.set(path, ""); }
  }
  return texts.get(path);
};

/** Files that name this variable, ignoring the line that declares it. */
// This file names every allowlisted variable in its own comments, so it is never a reader.
const SELF = "scripts/verify-declared-names-have-readers.mjs";
// A comment that mentions a name is not a reader. Without this, the comment beside an allowlist entry
// counts as the reader that retires it, and the check reports every entry as stale on its first run.
const codeCache = new Map();
const CODE = (body, path) => {
  if (codeCache.has(path)) return codeCache.get(path);
  const out = body.split("\n").filter((line) => {
  const t = line.trim();
    return t && !/^(#|\/\/|\/\*|\*|<!--)/.test(t);
  }).join("\n");
  codeCache.set(path, out);
  return out;
};
function readers(name, declaredIn) {
  const hits = [];
  for (const path of tracked) {
    if (!TEXT.test(path) || path === SELF) continue;
    const body = CODE(textOf(path), path);
    if (!body.includes(name)) continue;
    if (path !== declaredIn) { hits.push(path); continue; }
    // In the declaring file the name may still be read by its own shell; drop only the declaration lines.
    const rest = body.split("\n").filter((line) => !new RegExp("^\\s*" + name + "\\s*:").test(line)).join("\n");
    if (rest.includes(name)) hits.push(path);
  }
  return hits;
}

const problems = [];
const summary = [];
const note = (label, total, unread) => summary.push(`${label}: ${total} declared, ${unread} with no reader`);

// 1. Workflow env
const files = existsSync(WORKFLOWS) ? readdirSync(WORKFLOWS).filter((f) => /\.ya?ml$/.test(f)).sort() : [];
if (files.length === 0) {
  console.error("::error::declared-name check: no workflow files were read, so this check verified nothing.");
  process.exit(1);
}
let envTotal = 0, envUnread = 0;
const allowedSeen = [];
const envSeen = new Set();
for (const file of files) {
  const rel = `.github/workflows/${file}`;
  const doc = parseWorkflow(rel);
  const visit = (env, job, step) => {
    if (!env || typeof env !== "object" || Array.isArray(env)) return;
    for (const name of Object.keys(env)) {
      const key = `${rel}|${job}|${step}|${name}`;
      if (envSeen.has(key)) continue;
      envSeen.add(key);
      envTotal += 1;
      if (ALLOWED.has(name)) { allowedSeen.push({ surface: "env", name, where: rel }); continue; }
      if (readers(name, rel).length === 0) { envUnread += 1; problems.push({ surface: "env", name, where: `${rel} (${job}${step ? ", " + step : ""})` }); }
    }
  };
  for (const [jobName, job] of Object.entries(doc?.jobs ?? {})) {
    visit(job?.env, jobName, "");
    for (const step of Array.isArray(job?.steps) ? job.steps : []) visit(step?.env, jobName, step?.name ?? "");
  }
}
note("workflow env", envTotal, envUnread);

// 2. Inputs
let inTotal = 0, inUnread = 0;
for (const file of files) {
  const rel = `.github/workflows/${file}`;
  const doc = parseWorkflow(rel);
  const on = doc?.on ?? {};
  for (const cfg of Object.values(on ?? {})) {
    if (!cfg || typeof cfg !== "object") continue;
    for (const name of Object.keys(cfg.inputs ?? {})) {
      inTotal += 1;
      const body = textOf(rel);
      const read = body.includes(`inputs.${name}`) || body.includes(`github.event.inputs.${name}`) ||
        body.includes(`inputs['${name}']`) || body.includes(`inputs["${name}"]`);
      if (!read) { inUnread += 1; problems.push({ surface: "input", name, where: rel }); }
    }
  }
}
note("workflow inputs", inTotal, inUnread);

// 3. Job outputs
let outTotal = 0, outUnread = 0;
for (const file of files) {
  const rel = `.github/workflows/${file}`;
  const doc = parseWorkflow(rel);
  for (const [jobName, job] of Object.entries(doc?.jobs ?? {})) {
    for (const name of Object.keys(job?.outputs ?? {})) {
      outTotal += 1;
      const used = tracked.some((p) => TEXT.test(p) && textOf(p).includes(`needs.${jobName}.outputs.${name}`));
      if (!used) { outUnread += 1; problems.push({ surface: "output", name, where: `${rel} (${jobName})` }); }
    }
  }
}
note("job outputs", outTotal, outUnread);

// 4. Secret registry
if (!existsSync(join(ROOT, REGISTRY))) {
  console.error(`::error::declared-name check: ${REGISTRY} is missing, so the registry surface verified nothing.`);
  process.exit(1);
}
const registry = textOf(REGISTRY);
const keys = [...registry.matchAll(/key:\s*["']([A-Z0-9_]+)["']/g)].map((m) => m[1]);
if (keys.length === 0) {
  console.error("::error::declared-name check: the secret registry yielded no keys, so this surface verified nothing.");
  process.exit(1);
}
let regUnread = 0;
for (const key of [...new Set(keys)]) {
  if (ALLOWED.has(key)) { allowedSeen.push({ surface: "registry", name: key, where: REGISTRY }); continue; }
  if (readers(key, REGISTRY).length === 0) { regUnread += 1; problems.push({ surface: "registry", name: key, where: REGISTRY }); }
}
note("secret registry", new Set(keys).size, regUnread);

for (const line of summary) console.log("declared-name check: " + line);

// An allowlist that never shrinks is a set of permanent exemptions. Every entry is re-tested: if the
// name now has a reader, the exemption is stale and fails the check, so the list demands its own cleanup
// instead of relying on someone remembering a comment.
const staleAllowlist = [];
for (const entry of allowedSeen) {
  if (readers(entry.name, entry.where).length > 0) staleAllowlist.push(entry);
}

if (problems.length || staleAllowlist.length) {
  for (const entry of staleAllowlist) {
    console.error(`::error::allowlist entry "${entry.name}" (${entry.surface} in ${entry.where}) is no longer needed: it has a reader now. Remove it from ALLOWED, because an allowlist that does not shrink is a set of permanent exemptions.`);
  }
  for (const p of problems) console.error(`::error::${p.surface} "${p.name}" in ${p.where} has no reader. A name that states a guarantee and executes nothing is the defect this check exists for.`);
  if (problems.length) console.error(`declared-name check FAILED: ${problems.length} declared name(s) with no reader.`);
  if (staleAllowlist.length) console.error(`declared-name check FAILED: ${staleAllowlist.length} stale allowlist entr(ies).`);
  process.exit(1);
}
console.log("declared-name check: every declared env var, input, output and registry key has a reader.");

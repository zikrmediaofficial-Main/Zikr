#!/usr/bin/env node
// Decide whether a release may skip the Edge Function deploy because production already
// runs main's function sources, and prove it instead of asserting it.
//
// The proof has two halves, both machine-checked:
//   1. Source: every function file that differs from the recorded deployed baseline must be
//      either the shared CORS module or an exact, declared inert change (exemptions file).
//      Anything else fails the skip and demands a real deploy.
//   2. Live: for the shared CORS module, the expectations are parsed out of main's own
//      cors.ts and asserted against the deployed functions' own responses. A gateway answer
//      is rejected, so the probe can only pass on the function runtime.
//
// Exit 0 prints a skip record. Exit 1 means the deploy must run.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const FUNCTIONS_DIR = "supabase/functions";
const SHARED_CORS = "supabase/functions/_shared/cors.ts";

export function parseCorsContract(source) {
  const canonical = source.match(/const CANONICAL_ORIGIN = '([^']+)'/);
  if (!canonical) throw new Error("cors.ts no longer declares CANONICAL_ORIGIN");
  const list = source.match(/const KNOWN_SITE_ORIGINS = \[([\s\S]*?)\];/);
  if (!list) throw new Error("cors.ts no longer declares KNOWN_SITE_ORIGINS");
  const origins = list[1]
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => (entry === "CANONICAL_ORIGIN" ? canonical[1] : entry.replace(/^'|'$/g, "")));
  const header = (name) => {
    const match = source.match(new RegExp(`'${name}': '([^']+)'`));
    if (!match) throw new Error(`cors.ts no longer sets ${name}`);
    return match[1];
  };
  const maxAge = source.match(/const maxAge = (\d+)/) || source.match(/'Access-Control-Max-Age': (\d+)/);
  return {
    canonicalOrigin: canonical[1],
    knownOrigins: origins,
    allowHeaders: header("Access-Control-Allow-Headers"),
    allowMethods: header("Access-Control-Allow-Methods"),
    allowMaxAge: maxAge ? maxAge[1] : header("Access-Control-Max-Age"),
  };
}

export function diffLinesByFile(diffText) {
  const files = new Map();
  let current = null;
  for (const line of diffText.split("\n")) {
    if (line.startsWith("+++ b/")) {
      current = line.slice("+++ b/".length).trim();
      if (!files.has(current)) files.set(current, { added: [], removed: [] });
      continue;
    }
    if (line.startsWith("--- a/")) continue;
    if (!current) continue;
    if (line.startsWith("+")) files.get(current).added.push(line.slice(1));
    else if (line.startsWith("-")) files.get(current).removed.push(line.slice(1));
  }
  return files;
}

// Pure classification, so the contract test can prove the rule without a network call.
export function classifyFunctionChanges({ changedFiles, diffs, exemptions }) {
  const probes = [];
  const exempted = [];
  const blocked = [];
  for (const file of changedFiles) {
    const diff = diffs.get(file) ?? { added: [], removed: [] };
    if (file === SHARED_CORS) {
      probes.push(file);
      continue;
    }
    const exemption = exemptions.find((entry) => entry.path === file);
    if (exemption) {
      const addedOk = diff.added.every((line) => new RegExp(exemption.added_lines_match).test(line));
      const removedOk = diff.removed.every((line) => new RegExp(exemption.removed_lines_match).test(line));
      const touched = diff.added.length + diff.removed.length;
      if (addedOk && removedOk && touched > 0) {
        exempted.push({ path: file, why: exemption.why, added: diff.added.length, removed: diff.removed.length });
        continue;
      }
    }
    blocked.push(file);
  }
  return { probes, exempted, blocked };
}

export function functionsImportingSharedCors(root = FUNCTIONS_DIR) {
  const names = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith("_")) continue;
    const index = path.join(root, entry.name, "index.ts");
    if (!existsSync(index)) continue;
    if (readFileSync(index, "utf8").includes("_shared/cors")) names.push(entry.name);
  }
  return names.sort();
}

async function probeFunction(projectRef, fn, contract) {
  const url = `https://${projectRef}.supabase.co/functions/v1/${fn}`;
  const unknownOrigin = "https://not-a-zikr-origin.invalid";
  const failures = [];
  const checks = [
    ...contract.knownOrigins.map((origin) => ({ origin, expected: origin })),
    { origin: unknownOrigin, expected: contract.canonicalOrigin },
  ];
  for (const { origin, expected } of checks) {
    const response = await fetch(url, {
      method: "OPTIONS",
      headers: { Origin: origin, "Access-Control-Request-Method": "POST" },
    });
    const servedBy = response.headers.get("x-served-by") ?? "";
    const acao = response.headers.get("access-control-allow-origin") ?? "";
    if (response.status !== 204) failures.push(`${fn} ${origin}: expected 204, got ${response.status}`);
    if (!servedBy.includes("supabase-edge-runtime")) {
      failures.push(`${fn} ${origin}: answer did not come from the function runtime (x-served-by: ${servedBy || "absent"})`);
    }
    if (acao !== expected) failures.push(`${fn} ${origin}: allow-origin ${acao || "absent"}, expected ${expected}`);
    const allowHeaders = response.headers.get("access-control-allow-headers") ?? "";
    if (allowHeaders !== contract.allowHeaders) {
      failures.push(`${fn} ${origin}: allow-headers "${allowHeaders}", expected "${contract.allowHeaders}"`);
    }
    const allowMethods = response.headers.get("access-control-allow-methods") ?? "";
    if (allowMethods !== contract.allowMethods) {
      failures.push(`${fn} ${origin}: allow-methods "${allowMethods}", expected "${contract.allowMethods}"`);
    }
    const maxAge = response.headers.get("access-control-max-age") ?? "";
    if (maxAge !== String(contract.allowMaxAge)) {
      failures.push(`${fn} ${origin}: max-age "${maxAge}", expected "${contract.allowMaxAge}"`);
    }
  }
  return failures;
}

async function main() {
  const args = new Map();
  const argv = process.argv.slice(2);
  for (let index = 0; index < argv.length; index += 1) {
    const raw = argv[index];
    if (!raw.startsWith("--")) continue;
    const [key, ...rest] = raw.split("=");
    if (rest.length) args.set(key.slice(2), rest.join("="));
    else if (argv[index + 1] && !argv[index + 1].startsWith("--")) args.set(key.slice(2), argv[++index]);
    else args.set(key.slice(2), "true");
  }
  const projectRef = args.get("project-ref") ?? process.env.EXPECTED_PROJECT_REF;
  const baselinePath = args.get("baseline") ?? ".github/edge-functions-deployed.json";
  const exemptionsPath = args.get("exemptions") ?? "scripts/edge-function-deploy-exemptions.json";
  const head = args.get("head") ?? "HEAD";
  if (!projectRef) {
    console.error("verify-deployed-edge-functions: --project-ref is required");
    process.exit(1);
  }
  const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
  if (!baseline.commit || !/^[0-9a-f]{40}$/.test(baseline.commit)) {
    console.error(`verify-deployed-edge-functions: ${baselinePath} must record the 40-character commit whose functions production runs`);
    process.exit(1);
  }
  const exemptions = JSON.parse(readFileSync(exemptionsPath, "utf8")).exemptions ?? [];

  const diff = execFileSync(
    "git",
    ["diff", "--unified=0", "--no-color", `${baseline.commit}`, head, "--", FUNCTIONS_DIR],
    { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
  );
  const changedFiles = execFileSync(
    "git",
    ["diff", "--name-only", `${baseline.commit}`, head, "--", FUNCTIONS_DIR],
    { encoding: "utf8" },
  )
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const verdict = classifyFunctionChanges({ changedFiles, diffs: diffLinesByFile(diff), exemptions });

  console.log(`verify-deployed-edge-functions: baseline ${baseline.commit}`);
  console.log(`verify-deployed-edge-functions: ${changedFiles.length} function file(s) differ from the deployed baseline`);
  for (const entry of verdict.exempted) {
    console.log(`verify-deployed-edge-functions: exempt (${entry.added}+/${entry.removed}-): ${entry.path} — ${entry.why}`);
  }
  for (const file of verdict.probes) console.log(`verify-deployed-edge-functions: proving live: ${file}`);

  if (verdict.blocked.length) {
    for (const file of verdict.blocked) {
      console.error(`verify-deployed-edge-functions: ${file} changed in a way a live contract probe cannot prove`);
    }
    console.error("verify-deployed-edge-functions: a real Edge Function deploy is required; refusing to skip");
    process.exit(1);
  }
  if (!verdict.probes.length) {
    console.error("verify-deployed-edge-functions: nothing in the diff proves the deployed functions match main; refusing to skip");
    process.exit(1);
  }

  const contract = parseCorsContract(readFileSync(SHARED_CORS, "utf8"));
  const functions = functionsImportingSharedCors();
  if (!functions.length) {
    console.error("verify-deployed-edge-functions: no function imports the shared CORS module; nothing to prove");
    process.exit(1);
  }
  const failures = [];
  for (const fn of functions) failures.push(...(await probeFunction(projectRef, fn, contract)));
  if (failures.length) {
    for (const failure of failures) console.error(`verify-deployed-edge-functions: ${failure}`);
    console.error("verify-deployed-edge-functions: the deployed functions do not match main's CORS contract; a real deploy is required");
    process.exit(1);
  }

  const record = [
    "EDGE FUNCTION DEPLOY SKIPPED (verified, not assumed)",
    `baseline (what production runs): ${baseline.commit}`,
    `proved live on: ${functions.join(", ")}`,
    `origins asserted: ${contract.knownOrigins.join(", ")}, plus an unknown origin falling back to ${contract.canonicalOrigin}`,
    `headers asserted: allow-origin, allow-headers (${contract.allowHeaders}), allow-methods (${contract.allowMethods}), max-age (${contract.allowMaxAge})`,
    `provenance asserted: every answer carried x-served-by: supabase-edge-runtime`,
    ...verdict.exempted.map((entry) => `exempt change: ${entry.path} (+${entry.added}/-${entry.removed}) — ${entry.why}`),
    "not covered by this proof: any function logic outside the shared CORS module. The diff above is the whole surface.",
  ];
  for (const line of record) console.log(`verify-deployed-edge-functions: ${line}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const { appendFileSync } = await import("node:fs");
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, ["## " + record[0], ...record.slice(1).map((line) => `- ${line}`), ""].join("\n"));
  }
  process.exit(0);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}

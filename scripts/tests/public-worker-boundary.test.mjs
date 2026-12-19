// The public Worker is built from a tree with the admin surface deleted:
//   rm -rf "src/app/(admin)/admin" src/app/api/admin src/features/admin src/features/automation
// That step is only safe while nothing outside those trees imports from them. The admin
// secret vault broke that rule once: gemini-client, admin-rest and cloudinary imported
// secret-resolver, the pruned build could not resolve it, and the release failed at
// "Build the public worker without the admin surface" after the admin Worker had already
// been deployed. This test makes that class of breakage impossible to merge again.

import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const PRUNED_TREES = ["src/app/(admin)/admin", "src/app/api/admin", "src/features/admin", "src/features/automation"];

const deployWorkflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");
const pruneLine = deployWorkflow
  .split("\n")
  .map((line) => line.trim())
  .find((line) => line.startsWith("rm -rf ") && line.includes("src/features/admin"));
assert.ok(pruneLine, "the public Worker build must still prune the admin surface; if that changed, this test must change with it");

const prunedFromWorkflow = pruneLine
  .replace(/^rm -rf\s+/, "")
  .split(/\s+/)
  .map((token) => token.replace(/^["']|["']$/g, "").replace(/\/$/, ""))
  .filter((token) => token.startsWith("src/"));
for (const tree of prunedFromWorkflow) {
  assert.ok(PRUNED_TREES.includes(tree), `this test does not know about a newly pruned tree: ${tree}`);
}
assert.deepEqual(
  [...prunedFromWorkflow].sort(),
  [...PRUNED_TREES].sort(),
  "the pruned trees in the workflow and in this test must be the same set",
);

const isPruned = (relativePath) =>
  PRUNED_TREES.some((tree) => relativePath === tree || relativePath.startsWith(`${tree}/`));

function walk(directory) {
  const out = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.(ts|tsx|mts|js|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function importedSpecifiers(source) {
  const specifiers = [];
  const patterns = [
    /\bfrom\s+["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) specifiers.push(match[1]);
  }
  return specifiers;
}

const violations = [];
for (const file of walk("src")) {
  const relative = file.split(path.sep).join("/");
  if (isPruned(relative)) continue;
  for (const specifier of importedSpecifiers(readFileSync(file, "utf8"))) {
    let resolved = null;
    if (specifier.startsWith("@/")) resolved = `src/${specifier.slice(2)}`;
    else if (specifier.startsWith(".")) resolved = path.posix.normalize(path.posix.join(path.posix.dirname(relative), specifier));
    if (!resolved) continue;
    if (PRUNED_TREES.some((tree) => resolved === tree || resolved.startsWith(`${tree}/`))) {
      violations.push(`${relative} imports ${specifier}`);
    }
  }
}

assert.deepEqual(
  violations,
  [],
  "the public Worker build deletes the admin trees, so nothing outside them may import from them:\n" + violations.join("\n"),
);

// The scripts tree is not pruned, but a script that reaches into the admin surface would still
// break the pruned build when a runtime module pulls it in; keep those imports honest too.
const secretModulePaths = ["src/lib/secrets/secret-resolver.ts", "src/lib/secrets/secret-crypto.ts"];
for (const modulePath of secretModulePaths) {
  assert.ok(statSync(modulePath).isFile(), `${modulePath} must live outside the pruned trees, because runtime code imports it`);
}
assert.ok(
  readFileSync("src/lib/supabase/admin-rest.ts", "utf8").includes("@/lib/secrets/secret-resolver"),
  "the Supabase REST helper must resolve secrets from the shared module, not from the admin tree",
);

console.log("public Worker boundary contract passed: nothing outside the pruned trees imports from them.");

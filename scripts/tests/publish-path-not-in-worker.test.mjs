import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

// The publish path stages one copy of the master on disk, so
// scripts/verify-server-fs-imports.mjs allows it a node:fs import. An allowlist entry is exactly
// the thing that hides a real violation a year later, so this test holds the other half of the
// claim: that module can never be on the Worker path, because nothing the Worker builds imports it
// except as a type.
//
// If this fails, the fix is not to widen the assertion. It is either to stop importing the publish
// module from the Worker path, or to move the staging behind something the Worker never loads.

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..");
const PUBLISH_MODULE = "src/features/social/services/social-publishing.ts";
const MODULE_PATH = "features/social/services/social-publishing";

async function walk(dir) {
  const out = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full)));
    else if (/\.(?:ts|tsx|mts|cts)$/.test(entry.name)) out.push(full);
  }
  return out;
}

/** Every import of the publish module in one file, as { clause, typeOnly }. */
function importsOfModule(source) {
  const found = [];
  const pattern = /import\s+([\s\S]*?)\s+from\s+["']([^"']+)["']/g;
  let match;
  while ((match = pattern.exec(source)) !== null) {
    const clause = match[1].trim();
    const specifier = match[2];
    if (!specifier.includes(MODULE_PATH)) continue;
    const startsWithType = /^type\b/.test(clause);
    // `import { type A, type B } from ...` is erased as well, but only when every specifier is a
    // type. Anything else is a value import and loads the module at runtime.
    const named = clause.replace(/^\{|\}$/g, "").split(",").map((part) => part.trim()).filter(Boolean);
    const onlyInlineTypes = named.length > 0 && named.every((part) => /^type\s+/.test(part));
    found.push({ clause: clause.replace(/\s+/g, " ").slice(0, 120), typeOnly: startsWithType || onlyInlineTypes });
  }
  return found;
}

/** Every file the Worker build can reach: the app tree and the shared UI and server libraries. */
const reachable = [
  ...(await walk(path.join(root, "src", "app"))),
  ...(await walk(path.join(root, "src", "lib"))),
  ...(await walk(path.join(root, "src", "components"))),
];

const offenders = [];
let typeOnlyImports = 0;
for (const file of reachable) {
  const rel = path.relative(root, file).split(path.sep).join("/");
  if (rel === PUBLISH_MODULE) continue;
  const source = await readFile(file, "utf8");
  for (const found of importsOfModule(source)) {
    if (found.typeOnly) {
      typeOnlyImports += 1;
      continue;
    }
    offenders.push(rel + ": import " + found.clause);
  }
}

assert.deepEqual(
  offenders,
  [],
  "a module the Worker can reach imports the publish path as a value; the publish path stages a file on disk and must never run on the Worker",
);

// The two halves stay together: the allowlist entry without this test would be an unverified claim.
const guard = await readFile(path.join(root, "scripts", "verify-server-fs-imports.mjs"), "utf8");
assert.ok(
  guard.includes('"' + PUBLISH_MODULE + '"'),
  "the publish path is expected to be on the fs-imports allowlist; if it is not, this test is protecting nothing",
);

console.log(
  "publish path stays off the Worker path: " + reachable.length + " reachable files checked, " +
    typeOnlyImports + " type-only import(s)",
);

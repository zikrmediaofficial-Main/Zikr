// The guard that would have caught the 2026-12-23 admin deploy.
//
// The build produced .open-next/.build/durable-objects/*.js and the artifact did not carry them,
// because actions/upload-artifact skips dot-directories unless the step opts in. The deploy job
// then bundled a worker whose imports pointed at files that were not there, and production ended up
// serving two different commits: the public Worker had shipped, the admin Worker had not.
//
// What a worker needs is written in the worker's own import lines, so this asserts against those
// and not against a list somebody maintains by hand.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { missingImports, relativeSpecifiers } from "../../scripts/assert-build-carries-its-imports.mjs";

const tree = () => mkdtempSync(join(tmpdir(), "build-tree-"));

function write(root, path, body) {
  const full = join(root, path);
  mkdirSync(join(full, ".."), { recursive: true });
  writeFileSync(full, body);
}

// scripts/verify-local-imports.mjs reads this repository's source text, takes every import
// statement it finds and resolves the specifier against the filesystem. The fixtures below are
// worker files that only exist in a temp directory, so their import lines are assembled here rather
// than written out: written literally, that smoke check reads them as this file's own imports and
// fails on specifiers that are meant to be absent. Nothing about the fixture text changes - it is
// the same worker, character for character, at the moment it is written to disk.
const quoted = (path) => JSON.stringify(path);
const importedFrom = (path) => "from " + quoted(path);
const leafHandler = `import ${quoted("./deep/leaf.js")};\nexport const handle = () => {};\n`;

// A worker shaped like the one that failed: static, side-effect and dynamic imports, a package
// specifier that must be ignored, and a durable object that imports a second module of its own.
const WORKER = `
import { handle } ${importedFrom("./.build/handler.js")};
import ${quoted("./.build/side-effect.js")};
export default {
  async fetch(request, env) {
    const { cache } = await import(${quoted("./.build/durable-objects/sharded-tag-cache.js")});
    const purge = require(${quoted("./.build/durable-objects/bucket-cache-purge.js")});
    return handle(request, env, cache, purge);
  },
};
`;

// 1. The specifier reader takes relative imports of every shape and ignores packages.
{
  const found = relativeSpecifiers(WORKER);
  for (const expected of [
    "./.build/handler.js",
    "./.build/side-effect.js",
    "./.build/durable-objects/sharded-tag-cache.js",
    "./.build/durable-objects/bucket-cache-purge.js",
  ]) {
    assert.ok(found.includes(expected), `expected ${expected} in ${JSON.stringify(found)}`);
  }
  assert.ok(!found.some((specifier) => specifier === "node:fs" || specifier === "hono"), "package specifiers are not the tree's problem");
}

// 2. A complete tree passes, including the dot-directory the artifact dropped.
{
  const root = tree();
  write(root, "worker.js", WORKER);
  write(root, ".build/handler.js", leafHandler);
  write(root, ".build/deep/leaf.js", "export const leaf = 1;\n");
  write(root, ".build/side-effect.js", "globalThis.x = 1;\n");
  write(root, ".build/durable-objects/sharded-tag-cache.js", "export const cache = 1;\n");
  write(root, ".build/durable-objects/bucket-cache-purge.js", "module.exports = 1;\n");
  const { missing, checked } = missingImports(root);
  assert.deepEqual(missing, [], "a complete tree must pass");
  assert.ok(checked >= 5, `the walk must follow the imports, checked ${checked}`);
}

// 3. The tree the artifact actually produced fails, and names the durable objects.
{
  const root = tree();
  write(root, "worker.js", WORKER);
  write(root, ".build/handler.js", "export const handle = () => {};\n");
  write(root, ".build/side-effect.js", "globalThis.x = 1;\n");
  const { missing } = missingImports(root);
  const named = missing.map((entry) => entry.specifier);
  assert.ok(named.includes("./.build/durable-objects/sharded-tag-cache.js"), "the dynamic import must be followed");
  assert.ok(named.includes("./.build/durable-objects/bucket-cache-purge.js"), "the require must be followed");
  assert.ok(!named.includes("./.build/handler.js"), "a module that is present must not be reported");
}

// 4. A tree with no worker at all is a failure, not a pass.
{
  const root = tree();
  write(root, ".build/handler.js", "export const handle = () => {};\n");
  const { missing } = missingImports(root);
  assert.equal(missing.length, 1);
  assert.equal(missing[0].specifier, "(the worker itself)");
}

// 5. The command exits non-zero and says what is missing, so a workflow step stops there.
{
  const root = tree();
  write(root, "worker.js", WORKER);
  write(root, ".build/handler.js", "export const handle = () => {};\n");
  write(root, ".build/side-effect.js", "globalThis.x = 1;\n");
  let failed = false;
  try {
    execFileSync(process.execPath, ["scripts/assert-build-carries-its-imports.mjs", root], { encoding: "utf8" });
  } catch (error) {
    failed = true;
    const message = String(error.stderr ?? "");
    assert.match(message, /INCOMPLETE/, "the failure must say the tree is incomplete");
    assert.match(message, /durable-objects\/sharded-tag-cache\.js/, "the failure must name the missing module");
    assert.match(message, /include-hidden-files/, "the failure must name the cause a reader can act on");
  }
  assert.ok(failed, "an incomplete tree must exit non-zero");
}

// 6. A complete tree exits zero, so the guard does not red a healthy build.
{
  const root = tree();
  write(root, "worker.js", WORKER);
  write(root, ".build/handler.js", leafHandler);
  write(root, ".build/deep/leaf.js", "export const leaf = 1;\n");
  write(root, ".build/side-effect.js", "globalThis.x = 1;\n");
  write(root, ".build/durable-objects/sharded-tag-cache.js", "export const cache = 1;\n");
  write(root, ".build/durable-objects/bucket-cache-purge.js", "module.exports = 1;\n");
  const output = execFileSync(process.execPath, ["scripts/assert-build-carries-its-imports.mjs", root], { encoding: "utf8" });
  assert.match(output, /complete/);
}

console.log("✅ The build-completeness guard follows the worker's own imports and fails on a tree the artifact truncated");

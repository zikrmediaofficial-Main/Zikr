// Next's tracer prunes lib/native-route.external.js because its only callers sit behind
// experimental.goRoutes / runtime === 'go', which this project does not use. OpenNext still
// bundles next-server verbatim, so handler.mjs carries a literal
// require("./lib/native-route.external") for a file the tree does not contain, and
// scripts/assert-build-carries-its-imports.mjs failed the 2026-12-23 deploy build
// (run 51300230091) before anything shipped.
//
// The fix is outputFileTracingIncludes in next.config.ts carrying the module and its two
// siblings. This test holds both halves: the config must declare all three (a missing entry
// is the regression), and the completeness guard must still fail on a genuinely missing
// module - including a missing sibling of a present one - so the fix can never be read as
// "excuse this import" instead of "carry this file".

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { missingImports } from "../assert-build-carries-its-imports.mjs";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const config = readFileSync("next.config.ts", "utf8");

const TRACED = [
  "./node_modules/next/dist/server/lib/native-route.external.js",
  "./node_modules/next/dist/server/lib/native-route-proxy.js",
  "./node_modules/next/dist/server/lib/native-headers.js",
];

const includesAt = config.indexOf("\n  outputFileTracingIncludes:");
const excludesAt = config.indexOf("\n  outputFileTracingExcludes:");
const includesBlock = includesAt >= 0 && excludesAt > includesAt ? config.slice(includesAt, excludesAt) : "";
assert.ok(includesBlock.length > 0, "next.config.ts must declare outputFileTracingIncludes before the excludes");
for (const path of TRACED) {
  assert.ok(
    includesBlock.includes(path),
    `outputFileTracingIncludes must carry ${path}: without it the tracer prunes the file and the OpenNext tree imports a module it does not contain`,
  );
}

// The guard still bites: a tree whose worker requires a missing sibling fails and names it.
// Fixture specifiers are assembled at runtime for the same reason
// assert-build-carries-its-imports.test.mjs does it: verify-local-imports reads this file's
// own text and would otherwise chase specifiers meant to be absent.
const quoted = (path) => JSON.stringify(path);
const tree = () => mkdtempSync(join(tmpdir(), "native-route-tree-"));
function write(root, path, body) {
  const full = join(root, path);
  mkdirSync(join(full, ".."), { recursive: true });
  writeFileSync(full, body);
}

{
  const root = tree();
  write(root, "worker.js", `import { handle } from ${quoted("./handler.js")};\nexport default { fetch: handle };\n`);
  write(root, "handler.js", `const { NativeRouteManager } = require(${quoted("./lib/native-route.external")});\nmodule.exports = { NativeRouteManager };\n`);
  write(root, "lib/native-route.external.js", `require(${quoted("./native-route-proxy")});\nrequire(${quoted("./native-headers")});\nmodule.exports = {};\n`);
  // native-route-proxy.js deliberately absent: the walk must follow the present module's own
  // requires and fail on the sibling, not stop at the first missing file it was handed.
  write(root, "lib/native-headers.js", "module.exports = {};\n");
  const { missing } = missingImports(root);
  const named = missing.map((entry) => entry.specifier);
  assert.ok(
    named.includes("./native-route-proxy"),
    `a missing sibling must still fail the guard; got ${JSON.stringify(named)}`,
  );
}

{
  const root = tree();
  write(root, "worker.js", `import { handle } from ${quoted("./handler.js")};\nexport default { fetch: handle };\n`);
  write(root, "handler.js", `const { NativeRouteManager } = require(${quoted("./lib/native-route.external")});\nmodule.exports = { NativeRouteManager };\n`);
  write(root, "lib/native-route.external.js", `require(${quoted("./native-route-proxy")});\nrequire(${quoted("./native-headers")});\nmodule.exports = {};\n`);
  write(root, "lib/native-route-proxy.js", `require(${quoted("./native-headers")});\nmodule.exports = {};\n`);
  write(root, "lib/native-headers.js", "module.exports = {};\n");
  const { missing } = missingImports(root);
  assert.deepEqual(missing, [], "a tree carrying the module and both siblings must pass");
  const output = execFileSync(process.execPath, ["scripts/assert-build-carries-its-imports.mjs", root], { encoding: "utf8" });
  assert.match(output, /complete/, "the command must exit zero on a complete tree");
}

console.log("native-route tracing: the three modules are declared for tracing, and the completeness guard still fails on a missing sibling");

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync("src/features/releases/services/github-release-manager.ts", "utf8");
const tagChecks = source.match(/\/\^v[^\n]*?\$\/\.test\(tag\)/g) ?? [];
assert.ok(tagChecks.length >= 2, "release manager must validate tags in dispatch and recovery");
for (const check of tagChecks) {
  assert.ok(!check.includes("\\\\"), "tag regex must not double-escape backslashes: " + check);
  const regex = new Function("return " + check.replace(/\.test\(tag\)$/, ""))();
  assert.ok(regex.test("v1.1.16"), "tag regex must accept v1.1.16");
  assert.ok(!regex.test("v1.1"), "tag regex must reject v1.1");
}
console.log("release-manager-regex test passed");

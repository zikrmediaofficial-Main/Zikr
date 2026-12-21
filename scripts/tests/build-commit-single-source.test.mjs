/**
 * The commit the health surface reports comes from the build, and from one file.
 *
 * It has been wrong twice for the same reason - a lookup that could drift from the build - so the
 * test runs the generator, checks it wrote the commit being built, and checks both surfaces read the
 * generated module rather than an environment variable that can go stale.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

execFileSync(process.execPath, ["scripts/write-build-commit.mjs"], { stdio: "pipe" });

const generated = readFileSync("src/lib/build-commit.generated.ts", "utf8");
const value = /BUILD_COMMIT = "([^"]*)"/.exec(generated)?.[1];
assert.ok(value !== undefined, "the generator must write a BUILD_COMMIT constant");

const expected = process.env.ZIKR_COMMIT_SHA || process.env.GITHUB_SHA || execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
assert.equal(value, expected, "the generated commit must be the commit being built");

for (const file of ["worker.ts", "src/app/api/health/route.ts"]) {
  const source = readFileSync(file, "utf8");
  assert.match(source, /from ["'].*build-commit\.generated["']/, `${file} must read the generated commit`);
  assert.doesNotMatch(
    source,
    /CF_PAGES_COMMIT_SHA|process\.env\.ZIKR_COMMIT_SHA|fromEnv\("ZIKR_COMMIT_SHA"\)/,
    `${file} must not resolve the commit from the environment: that is the lookup that went stale`,
  );
}

console.log(`build-commit-single-source: the generator writes ${value.slice(0, 8)}, both surfaces import it, neither reads the environment`);

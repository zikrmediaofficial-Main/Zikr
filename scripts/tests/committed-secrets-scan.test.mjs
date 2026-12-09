import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const script = resolve("scripts/verify-no-committed-secrets.mjs");
const dir = mkdtempSync(join(tmpdir(), "secret-scan-"));
const git = (...args) => execFileSync("git", args, { cwd: dir, stdio: "pipe" });
git("init", "-q");
writeFileSync(join(dir, "clean.txt"), "nothing here\n");
git("add", ".");
assert.equal(spawnSync("node", [script], { cwd: dir }).status, 0, "clean repo must pass");

const fake = ["ghp", "_", "a".repeat(40)].join("");
writeFileSync(join(dir, "leak.env"), `TOKEN=${fake}\n`);
git("add", ".");
const result = spawnSync("node", [script], { cwd: dir, encoding: "utf8" });
assert.equal(result.status, 1, "leaked token must fail");
assert.ok(result.stderr.includes("leak.env:1 GitHub token"));
assert.equal(result.stderr.includes(fake), false, "scanner must never print the secret value");

// The repository is public, so coverage has to be the whole tracked tree, not a hand-kept
// path list: a leak three directories deep must fail exactly like one at the root.
const deep = join(dir, "src", "features", "deep", "nested");
execFileSync("mkdir", ["-p", deep]);
const deepFake = ["sk", "-ant-", "b".repeat(28)].join("");
writeFileSync(join(deep, "config.ts"), `export const key = "${deepFake}";\n`);
git("add", ".");
const deepResult = spawnSync("node", [script], { cwd: dir, encoding: "utf8" });
assert.equal(deepResult.status, 1, "a secret in a nested path must fail");
assert.ok(
  deepResult.stderr.includes("src/features/deep/nested/config.ts:1 Anthropic key"),
  "the scanner must walk the whole tree",
);

// A tracked env file is a disclosure even when its values are empty today, because the
// next person to fill it in commits the values with it. .env.example is the exception.
const blank = mkdtempSync(join(tmpdir(), "secret-scan-env-"));
execFileSync("git", ["init", "-q"], { cwd: blank, stdio: "pipe" });
writeFileSync(join(blank, ".env.local"), "# blank\n");
writeFileSync(join(blank, ".env.example"), "NEXT_PUBLIC_SITE_URL=\n");
execFileSync("git", ["add", "."], { cwd: blank, stdio: "pipe" });
const envResult = spawnSync("node", [script], { cwd: blank, encoding: "utf8" });
assert.equal(envResult.status, 1, "a tracked env file must fail");
assert.ok(envResult.stderr.includes(".env.local:1 tracked env file"));
assert.equal(envResult.stderr.includes(".env.example:1"), false, "the example file stays allowed");

console.log("Committed secret scan contracts passed.");

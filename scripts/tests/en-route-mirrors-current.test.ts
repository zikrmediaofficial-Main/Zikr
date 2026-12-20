import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Rule: the English mirrors are compiled as they are committed, never regenerated into the build.
//
// On 2026-12-20 the deploy's build failed at `next build` with "en/favorites/page.tsx doesn't have a
// root layout" - after prebuild's generator reported "Generated 3 English route mirrors". The build
// was compiling a tree nobody had committed and nobody had compiled: three mirrors were rewritten
// during prebuild, and one of them Next rejected. Nothing in the pipeline had ever asked whether the
// committed tree and the generated tree were the same tree.
//
// The generator has answered that question since it was written (`--check` exits 1 and names every
// file that would change). It just was not being asked. prebuild asks it now, and this test keeps
// that true.

const GENERATOR = path.resolve("scripts/generate-en-routes.mjs");

// 1. The committed tree is current. This is the assertion that would have caught the deploy.
const current = execFileSync(process.execPath, [GENERATOR, "--check"], { encoding: "utf8" });
assert.match(current, /up to date \(\d+ routes\)/, `the committed English tree must match the generator; got: ${current.trim()}`);

// 2. The check can actually fail, and it names the file. Proven on a copy rather than by mutating
//    the working tree, so a failure here cannot leave the repository dirty.
const dir = mkdtempSync(path.join(tmpdir(), "en-mirrors-"));
try {
  mkdirSync(path.join(dir, "scripts"), { recursive: true });
  mkdirSync(path.join(dir, "src", "app"), { recursive: true });
  cpSync(GENERATOR, path.join(dir, "scripts", "generate-en-routes.mjs"));
  cpSync(path.resolve("src/app/(ar)"), path.join(dir, "src", "app", "(ar)"), { recursive: true });
  cpSync(path.resolve("src/app/en"), path.join(dir, "src", "app", "en"), { recursive: true });

  const copied = path.join(dir, "scripts", "generate-en-routes.mjs");
  assert.doesNotThrow(
    () => execFileSync(process.execPath, [copied, "--check"], { stdio: "pipe" }),
    "the copy must start out current, or this test proves nothing",
  );

  appendFileSync(path.join(dir, "src", "app", "en", "favorites", "page.tsx"), "\n// stale\n");
  let failed = "";
  try {
    execFileSync(process.execPath, [copied, "--check"], { stdio: "pipe" });
  } catch (error) {
    const thrown = error as { status?: number; stdout?: Buffer; stderr?: Buffer };
    failed = String(thrown.stdout ?? "") + String(thrown.stderr ?? "");
    assert.equal(thrown.status, 1, "a stale tree must exit 1, not some other failure");
  }
  assert.match(failed, /out of date/, "a stale tree must say so");
  assert.match(failed, /en\/favorites\/page\.tsx/, "a stale tree must name the file that would change");
} finally {
  rmSync(dir, { recursive: true, force: true });
}

// 3. prebuild checks rather than writes. A build that regenerates is a build compiling a tree no one
//    has seen; a build that checks fails loudly with the file named and the command to run.
const pkg = JSON.parse(execFileSync("node", ["-e", "process.stdout.write(require('node:fs').readFileSync('package.json','utf8'))"], { encoding: "utf8" })) as { scripts: Record<string, string> };
assert.match(
  pkg.scripts.prebuild,
  /node scripts\/generate-en-routes\.mjs --check/,
  "prebuild must run the generator in --check mode: writing during the build is what put an uncompiled tree in front of Next",
);
assert.ok(
  !/node scripts\/generate-en-routes\.mjs(?! --check)/.test(pkg.scripts.prebuild),
  "prebuild must not run the generator in write mode",
);

console.log("en-route-mirrors-current: ok (committed tree is current, the check fails and names the file, prebuild checks rather than writes)");

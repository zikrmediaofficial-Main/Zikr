// The nightly timing verifier measures for hours and then commits an allowlist. Two failures
// matter and only one of them is git's:
//
//   1. main moved, so the push is a non-fast-forward. A rebase fixes it.
//   2. main moved in a way that changes what was measured - the audio manifest, the mushaf pages,
//      the tokeniser, the verifier rules. That rebases cleanly and would publish an allowlist for
//      a corpus that no longer exists.
//
// The second case is the one this holds. Both tests run the real script against a real bare
// repository with two writers, because a stub of git would only prove that the stub works.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const script = resolve("scripts/quran/commit-timing-allowlist.mjs");
const ALLOWLIST = "src/quran/allowlist.json";
const MANIFEST = "public/offline-content/v1/quran_audio.json";
const PUSH_BRANCH = "automation/timing-allowlist-test";

const sh = (cwd, ...argv) => execFileSync("git", argv, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

/** A bare origin, the measuring writer (a), and another lane (b). */
function world() {
  const root = mkdtempSync(join(tmpdir(), "timing-allowlist-"));
  const origin = join(root, "origin.git");
  const bin = join(root, "bin");
  mkdirSync(bin, { recursive: true });
  const gh = join(bin, "gh");
  writeFileSync(gh, "#!/usr/bin/env node\nprocess.exit(0);\n");
  chmodSync(gh, 0o755);
  sh(root, "init", "-q", "--bare", "-b", "main", origin);
  const seed = join(root, "seed");
  sh(root, "clone", "-q", origin, seed);
  sh(seed, "config", "user.email", "seed@example.test");
  sh(seed, "config", "user.name", "seed");
  mkdirSync(join(seed, "src/quran"), { recursive: true });
  mkdirSync(join(seed, "public/offline-content/v1"), { recursive: true });
  mkdirSync(join(seed, "scripts/quran"), { recursive: true });
  writeFileSync(join(seed, "scripts/quran/commit-timing-allowlist.mjs"), readFileSync(script, "utf8"));
  writeFileSync(join(seed, ALLOWLIST), '["one"]\n');
  writeFileSync(join(seed, MANIFEST), '{"surahs":114}\n');
  writeFileSync(join(seed, "unrelated.txt"), "a\n");
  sh(seed, "add", "-A");
  sh(seed, "commit", "-qm", "seed");
  sh(seed, "push", "-q", "origin", "main");

  const a = join(root, "a");
  const b = join(root, "b");
  for (const dir of [a, b]) {
    sh(root, "clone", "-q", origin, dir);
    sh(dir, "config", "user.email", `${dir.slice(-1)}@example.test`);
    sh(dir, "config", "user.name", dir.slice(-1));
  }
  return { root, origin, a, b, bin };
}

function run(w) {
  try {
    const out = execFileSync(process.execPath, [script, "--allowlist", ALLOWLIST, "--input", MANIFEST, "--input", "scripts/quran/commit-timing-allowlist.mjs", "--push-branch", PUSH_BRANCH], {
      cwd: w.a,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        PATH: w.bin + (process.platform === "win32" ? ";" : ":") + process.env.PATH,
        GITHUB_REPOSITORY: "example/zikr-test",
        GH_TOKEN: "test-token",
      },
    });
    return { code: 0, out };
  } catch (error) {
    return { code: error.status, out: `${error.stdout ?? ""}${error.stderr ?? ""}` };
  }
}

const allowlistOnMain = (w) => sh(w.root, "--git-dir", w.origin, "show", "main:" + ALLOWLIST);
const allowlistOnPushBranch = (w) => sh(w.root, "--git-dir", w.origin, "show", PUSH_BRANCH + ":" + ALLOWLIST);
const pushBranchExists = (w) => {
  try { sh(w.root, "--git-dir", w.origin, "rev-parse", "--verify", "refs/heads/" + PUSH_BRANCH); return true; }
  catch { return false; }
};

// 1. An unrelated change lands while the verifier measures: the allowlist is still valid and is
//    published, on top of that change rather than over it.
{
  const w = world();
  writeFileSync(join(w.b, "unrelated.txt"), "b\n");
  sh(w.b, "commit", "-qam", "another lane");
  sh(w.b, "push", "-q", "origin", "main");
  writeFileSync(join(w.a, ALLOWLIST), '["one","two"]\n');
  const result = run(w);
  assert.equal(result.code, 0, result.out);
  assert.match(result.out, /opened\/updated a PR against main on attempt 1/);
  assert.equal(allowlistOnPushBranch(w), '["one","two"]');
  assert.equal(allowlistOnMain(w), '["one"]', "the automation branch must not write directly to main");
  assert.equal(sh(w.root, "--git-dir", w.origin, "show", "main:unrelated.txt"), "b");
}

// 2. A pinned input changes while the verifier measures, and rebases cleanly. The allowlist must
//    NOT be published: it describes a corpus that no longer exists. The run says which input moved
//    and exits with its own code, distinct from a git failure.
{
  const w = world();
  writeFileSync(join(w.b, MANIFEST), '{"surahs":114,"revised":true}\n');
  sh(w.b, "commit", "-qam", "the audio manifest is re-cut");
  sh(w.b, "push", "-q", "origin", "main");
  writeFileSync(join(w.a, ALLOWLIST), '["one","two"]\n');
  const result = run(w);
  assert.equal(result.code, 2, result.out);
  assert.match(result.out, /measured inputs changed/);
  assert.match(result.out, /quran_audio\.json/);
  assert.equal(allowlistOnMain(w), '["one"]', "a stale measurement must not reach main");
  assert.equal(pushBranchExists(w), false, "a stale measurement must not create an automation branch");
}

// 3. Nothing changed: no commit, no push, and it says so rather than reporting a quiet success.
{
  const w = world();
  const result = run(w);
  assert.equal(result.code, 0, result.out);
  assert.match(result.out, /did not change/);
  assert.equal(allowlistOnMain(w), '["one"]');
  assert.equal(pushBranchExists(w), false);
}

console.log("commit-timing-allowlist: unrelated drift publishes, pinned-input drift refuses, and an unchanged allowlist does nothing");

/**
 * The page-cache key rotates on a deploy, without reading anything.
 *
 * On 2026-12-22 /videos was dark for a day. The token had three possible components and only two
 * were wired: the static base ("1", a constant in wrangler.jsonc) and the row a publish bumps. The
 * deploy's bump answered HTTP 402 and the step still reported success, so the key never rotated;
 * and during the outage every entry was stored under the bare base, a key space no successful bump
 * ever retires. The fix is the build's commit as a third component: a deploy is new code, so the
 * key changes by construction, with no read, no bump and nothing that can answer 402.
 *
 * These assertions are about the rules that make that true, not about the Worker's spelling of
 * them: a deploy changes the token, a publish still changes it, the manual base still changes it,
 * a failed read does not collapse the token to the bare base, and a build that cannot name its
 * commit says so instead of quietly doing so.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { stripComments } from "../lib/source-code.mjs";

import {
  CACHE_TOKEN_COMMIT_PATTERN,
  cacheToken,
  usableCommit,
} from "../../src/lib/worker-cache-token";

const COMMIT = "4f2a9c1d8e7b6a5f4c3d2e1f0a9b8c7d6e5f4a3b";

// ── A deploy rotates the key ─────────────────────────────────────────────────
{
  const before = cacheToken("1", "aaaaaaa1", "7");
  const after = cacheToken("1", "bbbbbbb2", "7");
  assert.notEqual(before.token, after.token, "two builds must not share a key");
  assert.equal(
    before.token,
    "1.aaaaaaa1.7",
    "the token carries base, commit and the row"
  );
  assert.equal(after.token, "1.bbbbbbb2.7");
}

// ── Deterministic within one build ───────────────────────────────────────────
{
  const a = cacheToken("1", COMMIT, "7");
  const b = cacheToken("1", COMMIT, "7");
  assert.deepEqual(
    a,
    b,
    "same base, commit and row must give the same key, every time"
  );
}

// ── A publish still rotates the key between deploys ──────────────────────────
{
  const publish1 = cacheToken("1", COMMIT, "7");
  const publish2 = cacheToken("1", COMMIT, "8");
  assert.notEqual(
    publish1.token,
    publish2.token,
    "a publish does not change the commit, so the row must still move the key"
  );
}

// ── The manual base is still a lever ─────────────────────────────────────────
{
  const one = cacheToken("1", COMMIT, "7");
  const two = cacheToken("2", COMMIT, "7");
  assert.notEqual(
    one.token,
    two.token,
    "changing CACHE_VERSION by hand must still retire every entry"
  );
}

// ── A failed read falls back to a build-specific key, never the bare base ────
{
  const fallback = cacheToken("1", COMMIT, null);
  assert.equal(
    fallback.token,
    `1.${COMMIT}`,
    "with no row the token is the build part alone"
  );
  assert.notEqual(
    fallback.token,
    "1",
    "a build must never store under the bare base: no bump retires that key space"
  );
  const otherBuild = cacheToken("1", "aaaaaaa1", null);
  assert.notEqual(
    fallback.token,
    otherBuild.token,
    "two builds in an outage must not share a key either"
  );
}

// ── A build that cannot name its commit is reported, not hidden ──────────────
{
  for (const empty of ["", "   ", null, undefined]) {
    assert.equal(
      usableCommit(empty),
      null,
      `"${String(empty)}" is not a commit`
    );
  }
  for (const malformed of [
    "unknown",
    "HEAD",
    "abc12",
    "z".repeat(40),
    "a".repeat(41),
  ]) {
    assert.equal(
      usableCommit(malformed),
      null,
      `"${malformed}" is not a commit`
    );
  }
  const noCommit = cacheToken("1", "", "7");
  assert.equal(
    noCommit.commit,
    null,
    "the caller must be told no commit was used, so it can log it"
  );
  assert.equal(
    noCommit.build,
    "1",
    "without a commit the build part is the base"
  );
  assert.equal(noCommit.token, "1.7", "and the row still applies");
}

// ── Both lengths git actually writes are accepted ────────────────────────────
{
  assert.equal(usableCommit("4f2a9c1"), "4f2a9c1", "a short sha is a commit");
  assert.equal(usableCommit(COMMIT), COMMIT, "a full sha is a commit");
  assert.equal(
    usableCommit(`  ${COMMIT}\n`),
    COMMIT,
    "surrounding whitespace is not a different commit"
  );
  assert.equal(
    CACHE_TOKEN_COMMIT_PATTERN.test("4F2A9C1"),
    true,
    "git may write upper case"
  );
}

// ── The Worker's token is built from the build's commit ─────────────────────
{
  // Through the stripper: a comment saying the token carries BUILD_COMMIT must not satisfy this.
  const source = stripComments(readFileSync("worker.ts", "utf8"));
  const start = source.indexOf("async function cacheVersion(");
  assert.notEqual(start, -1, "worker.ts must still have a cacheVersion");
  const body = source.slice(
    start,
    source.indexOf("\nfunction cacheKeyFor", start)
  );
  assert.match(
    body,
    /BUILD_COMMIT|staticCommitToken/,
    "cacheVersion must take its commit from the generated build commit: that component is what makes a deploy rotate the key"
  );
  assert.match(
    body,
    /cacheToken\(/,
    "cacheVersion must assemble the token through cacheToken"
  );
}

console.log(
  "worker-cache-token: a deploy rotates the key, a publish still does, and no build shares the bare base"
);

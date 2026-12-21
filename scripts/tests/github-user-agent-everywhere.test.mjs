import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { stripComments } from "../lib/source-code.mjs";

// GitHub rejects a REST call with no User-Agent with 403 "Request forbidden by administrative
// rules. Please make sure your request has a User-Agent header." Node's fetch does not always
// send one, so every file that calls the GitHub API has to set it. This scans the source rather
// than a list, because the next GitHub call will be written by someone who did not read this.
//
// WHAT THIS READS, and what it used to read. It matched the literal `User-Agent` anywhere in the
// file, which is a question about the prose: a file whose header key was lowercase and whose
// comment said "no User-Agent" passed, and a file could pass by describing the header instead of
// sending it. Comments are stripped first (`scripts/lib/source-code.mjs`), so prose cannot answer
// this question in either direction - it cannot satisfy the check, and a GitHub URL quoted in a
// comment no longer makes a file look like a caller.
//
// What is left is a header key in code: an object-literal key or the first argument of `Headers.set`.
// Both are the places a header is actually set; a bare string containing "User-Agent" is not.
//
// THE CASE. The key is matched case-insensitively on purpose. HTTP field names are case-insensitive
// (RFC 9110 §5.1) and GitHub accepts any spelling, so `"user-agent": "ZIKR-media-release"` is a
// correct header and this guard must not fail it - the merge lane added exactly that key on
// 2026-12-21 and the old, case-sensitive match would have reported correct code as a defect. The
// guard is asking whether the header is sent, not how it is spelled.
//
// THE FIXTURES at the bottom assert that shape directly: a comment naming the header does not pass,
// a lowercase key does, and deleting the key fails.

/** A header key in code: `"User-Agent": ...` or `.set("User-Agent", ...)`, in any case. */
const OBJECT_KEY = /(['"`])user-agent\1\s*:/i;
const HEADERS_SET = /\.set\(\s*(['"`])user-agent\1\s*,/i;

/** True when the file calls the GitHub API in code and sets no User-Agent header in code. */
function callsGitHubWithoutUserAgent(source) {
  const code = stripComments(source);
  if (!/api\.github\.com|GITHUB_API/.test(code)) return false;
  return !(OBJECT_KEY.test(code) || HEADERS_SET.test(code));
}

const roots = ["src/lib", "src/features", "src/app"];
const offenders = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) { walk(path); continue; }
    if (!/\.tsx?$/.test(path) || path.includes(".test.")) continue;
    if (callsGitHubWithoutUserAgent(readFileSync(path, "utf8"))) offenders.push(path);
  }
};
for (const root of roots) walk(root);

test("a comment cannot stand in for the header, and a real key in any case passes", () => {
  const call = 'const res = await fetch("https://api.github.com/repos/o/r", { headers });';
  assert.equal(
    callsGitHubWithoutUserAgent(`// GitHub refuses a REST call with no User-Agent header.\n${call}`),
    true,
    "a file that only writes about the header must be reported",
  );
  assert.equal(
    callsGitHubWithoutUserAgent(`const headers = { "user-agent": "zikr" };\n${call}`),
    false,
    "a lowercase header key is a correct header and must pass",
  );
  assert.equal(
    callsGitHubWithoutUserAgent(`const headers = { "User-Agent": "zikr" };\n${call}`),
    false,
    "the canonical spelling must pass",
  );
  assert.equal(
    callsGitHubWithoutUserAgent(`const headers = {};\n${call}`),
    true,
    "a call with no header key at all must be reported",
  );
});

assert.deepEqual(offenders, [], "GitHub call with no User-Agent header: " + offenders.join(", "));

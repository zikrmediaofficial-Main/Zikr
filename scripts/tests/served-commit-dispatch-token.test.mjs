// The served-commit dispatch is the only thing that makes a merge to main mean a deploy. It spent
// four hours on 2026-12-19 failing every run with "[dispatch] GH_TOKEN is not set; cannot read or
// dispatch" because it read the token from a repository secret, so nothing merged to main deployed
// itself while every other check stayed green.
//
// What is asserted here is the source of the token and the refusal to run without one, not the
// formatting of the file: a future edit may restructure the job, and it still has to satisfy both.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(".github/workflows/served-commit-dispatch.yml", "utf8");

// 1. The token comes from the workflow's own GITHUB_TOKEN, never from a secret that can be
//    rotated, removed or simply never set. permissions already grant actions: write.
assert.match(source, /actions:\s*write/, "the job must keep actions: write to be able to dispatch");
const tokenLines = source.split("\n").filter((line) => /GH_TOKEN:\s*\$\{\{/.test(line));
assert.ok(tokenLines.length > 0, "the workflow must pass a GH_TOKEN to the dispatch script");
for (const line of tokenLines) {
  assert.doesNotMatch(line, /secrets\./, `GH_TOKEN must not come from a repository secret: ${line.trim()}`);
  assert.match(line, /github\.token/, `GH_TOKEN must be github.token: ${line.trim()}`);
}

// 2. A missing token has to fail this job loudly. Without it the script exits non-zero on its own
//    with a line nobody reads, and the repository silently stops deploying.
assert.match(source, /-z\s+"?\$\{?GH_TOKEN\}?"?/, "the job must test the token for emptiness");
const guardBlock = source.slice(source.indexOf("GH_TOKEN"));
assert.match(guardBlock, /exit 1/, "the empty-token guard must exit non-zero");

console.log("served-commit-dispatch-token: ok (github.token, and an empty token fails the job)");

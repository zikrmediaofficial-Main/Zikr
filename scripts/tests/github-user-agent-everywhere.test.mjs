import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

// GitHub rejects a REST call with no User-Agent with 403 "Request forbidden by administrative
// rules. Please make sure your request has a User-Agent header." Node's fetch does not always
// send one, so every file that calls the GitHub API has to set it. This scans the source rather
// than a list, because the next GitHub call will be written by someone who did not read this.
const roots = ["src/lib", "src/features", "src/app"];
const offenders = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) { walk(path); continue; }
    if (!/\.tsx?$/.test(path) || path.includes(".test.")) continue;
    const source = readFileSync(path, "utf8");
    if (!/api\.github\.com|GITHUB_API/.test(source)) continue;
    if (!/User-Agent/.test(source)) offenders.push(path);
  }
};
for (const root of roots) walk(root);
assert.deepEqual(offenders, [], "GitHub call with no User-Agent: " + offenders.join(", "));

#!/usr/bin/env node
/**
 * Asserts both repositories are private. Exit 1 otherwise.
 *   GITHUB_TOKEN=... node scripts/backup/verify-private.mjs owner/repo owner/repo ...
 */
const token = process.env.GITHUB_TOKEN ?? "";
if (!token) throw new Error("GITHUB_TOKEN is required");
const repos = process.argv.slice(2);
if (!repos.length) throw new Error("pass at least one owner/repo");

let failed = 0;
for (const repo of repos) {
  const response = await fetch(`https://api.github.com/repos/${repo}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
  });
  if (!response.ok) {
    console.log(`FAIL ${repo} ${response.status}`);
    failed += 1;
    continue;
  }
  const data = await response.json();
  const isPrivate = data.private === true && data.visibility === "private";
  console.log(`${isPrivate ? "ok  " : "FAIL"} ${repo} private=${data.private} visibility=${data.visibility}`);
  if (!isPrivate) failed += 1;
}
process.exit(failed ? 1 : 0);

import { readFileSync } from "node:fs";

// GitHub's paginated jobs response (--slurp) for one triggering run attempt.
// A proof run may be green with a skipped generate job. The receipt, not the
// workflow title or conclusion by itself, controls the downstream publisher.
const pages = JSON.parse(readFileSync(0, "utf8"));
if (!Array.isArray(pages) || !pages.length || pages.some((page) => !Array.isArray(page?.jobs))) {
  throw new Error("Could not read GitHub Actions jobs for the triggering run attempt.");
}
const jobs = pages.flatMap((page) => page.jobs);
if (!Number.isSafeInteger(pages[0].total_count) || jobs.length !== pages[0].total_count) {
  throw new Error("GitHub Actions did not return the complete job list for the triggering run attempt.");
}
const candidates = jobs.filter((job) => job?.name === "generate");
if (candidates.length !== 1 || candidates[0].status !== "completed" || !candidates[0].conclusion) {
  throw new Error("Expected one completed generate job in the triggering run attempt.");
}
const [generate] = candidates;
console.error(`Triggering generate job: ${generate.conclusion}.`);
console.log(`allowed=${generate.conclusion === "success"}`);

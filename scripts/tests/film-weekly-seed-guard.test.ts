import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

// The two weekly seeders sit outside the daily loop, and that is where the guard was missing.
//
// They checked the automation key - which carries the week - and wrote film_hash, and never read it
// back. Two weeks that resolve to the same episode would mint a second row for one film. These are
// source assertions on purpose: the call site is what was absent, so the test that keeps it there
// has to look at the call site.

const source = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));

function bodyOf(marker: string): string {
  const start = source.indexOf(marker);
  assert.ok(start >= 0, `${marker} must exist in the worker`);
  const end = source.indexOf("\n}\n", start);
  assert.ok(end > start, `${marker} must have a body`);
  return source.slice(start, end);
}

const layl = bodyOf("async function seedWeeklyLaylEpisodeRequest");
assert.ok(layl.includes("filmSeedCollision("), "the weekly Layl seeder must ask whether the film already exists");
assert.ok(layl.includes("requestsHoldingFilm("), "and it must read the rows that hold it, not trust the key alone");
assert.ok(layl.includes("recordBranchSkip("), "a refused seed must be recorded, not silently skipped");
assert.ok(layl.includes("film_hash: laylFilmHash"), "the row it writes must carry the hash it checked");

const hady = bodyOf("export async function seedWeeklyHadyEpisodeRequest");
assert.ok(hady.includes("filmSeedCollision("), "the weekly Hady seeder must ask whether the film already exists");
assert.ok(hady.includes("requestsHoldingFilm("), "and it must read the rows that hold it");
assert.ok(hady.includes("recordBranchSkip("), "a refused seed must be recorded");
assert.ok(hady.includes("film_hash: hadyFilmHash"), "the row it writes must carry the hash it checked");

// The daily loop's own guard stays: this change adds two call sites, it does not move one.
const daily = bodyOf("export async function seedAutomatedVideoRequests");
assert.ok(daily.includes("filmSeedCollision("), "the daily loop's guard must stay where it is");

// And the publish side refuses rather than re-uploading.
const publishing = stripComments(readFileSync("scripts/jobs/social-publishing.ts", "utf8"));
assert.ok(
  publishing.includes("publishedPlatforms(row)"),
  "the publisher must count a platform published by the guard's rule, not by a remote id it may not have",
);
assert.ok(
  !/result\.ok === true && typeof result\.remoteId === "string"/.test(publishing),
  "the old rule - published only when a remote id came back - must not come back, because it re-uploads the film",
);

console.log("film seed guard: both weekly seeders ask the film's own question, and the publisher refuses a second upload.");

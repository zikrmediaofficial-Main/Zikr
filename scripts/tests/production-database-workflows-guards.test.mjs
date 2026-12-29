import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const retiredSupabaseProjectRef = ["zqtssvlv", "mkzeeyqghqfk"].join("");

const policies = [
  [".github/workflows/db-explain-companion-search.yml", "explain", "RUN_READ_ONLY_COMPANION_SEARCH_DIAGNOSTICS"],
  [".github/workflows/db-hadiths-index-choice.yml", "choose", "CREATE_HADITHS_FULL_GIN_INDEX"],
  [".github/workflows/db-reindex-hadiths-search.yml", "reindex", "REINDEX_HADITHS_SEARCH_PRODUCTION"],
  [".github/workflows/db-vacuum-hadiths.yml", "vacuum", "VACUUM_HADITHS_PRODUCTION"],
  [".github/workflows/d1-snapshot-throwaway.yml", "snapshot", "SNAPSHOT_SUPABASE_TABLES_TO_D1"],
];

for (const [path, job, token] of policies) {
  const source = readFileSync(path, "utf8");
  assert.match(source, /^  workflow_dispatch:\n    inputs:\n      confirmation:/m, path + ": typed confirmation input is required");

  // Extract a top-level GitHub Actions job through the next top-level job.
  // Do not stop at blank/comment lines inside steps.
  const lines = source.split("\n");
  const jobStart = lines.findIndex((line) => line === "  " + job + ":");
  assert.notEqual(jobStart, -1, path + ": target job must exist");
  let jobEnd = lines.findIndex((line, index) =>
    index > jobStart && /^  [a-zA-Z0-9_-]+:$/.test(line)
  );
  if (jobEnd === -1) jobEnd = lines.length;
  const block = lines.slice(jobStart, jobEnd).join("\n");

  assert.match(block, new RegExp("^    if: github\\.ref == 'refs/heads/main' && inputs\\.confirmation == '" + token + "'$", "m"), path + ": main-only typed confirmation is required");
  assert.match(block, /^    environment: production$/m, path + ": protected production environment is required");
}

for (const [path] of policies) {
  const source = readFileSync(path, "utf8");
  assert.doesNotMatch(source, new RegExp(retiredSupabaseProjectRef), path + ": retired Supabase project reference must not return");
}
console.log("production database workflow guards: all five operations require main, typed confirmation, and production environment");

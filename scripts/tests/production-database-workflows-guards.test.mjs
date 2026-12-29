import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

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
  const block = source.match(new RegExp("^  " + job + ":[\\s\\S]*?(?=^  [a-zA-Z0-9_-]+:|^\\n)", "m"))?.[0];
  assert.ok(block, path + ": target job must exist");
  assert.match(block, new RegExp("^    if: github\\.ref == 'refs/heads/main' && inputs\\.confirmation == '" + token + "'$", "m"), path + ": main-only typed confirmation is required");
  assert.match(block, /^    environment: production$/m, path + ": protected production environment is required");
}
for (const path of policies.map(([path]) => path)) {
  const source = readFileSync(path, "utf8");
  assert.doesNotMatch(source, /zqtssvlvmkzeeyqghqfk/, path + ": retired Supabase project reference must not return");
}
console.log("production database workflow guards: all five operations require main, typed confirmation, and production environment");

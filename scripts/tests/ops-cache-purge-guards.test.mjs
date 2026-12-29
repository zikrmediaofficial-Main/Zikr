import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/ops-purge-paths.yml", "utf8");
assert.ok(workflow.includes("confirmation:"), "confirmation input must exist");
assert.ok(workflow.includes("PURGE_PRODUCTION_CACHE_PATHS"), "typed confirmation token must exist");
assert.ok(workflow.includes("if: github.ref == 'refs/heads/main' && inputs.confirmation == 'PURGE_PRODUCTION_CACHE_PATHS'"), "job must be main-only");
assert.ok(workflow.includes("environment: production"), "protected production environment must be required");
assert.ok(workflow.includes("between 1 and 20 non-empty comma-separated paths"), "path count must be bounded");
assert.ok(workflow.includes("Duplicate cache purge paths are not allowed"), "duplicate paths must be refused");
assert.ok(workflow.includes("The edge purge will not run"), "partial Worker purge must stop the edge purge");
assert.ok(workflow.includes("steps.paths.outputs.paths"), "both purge stages must consume validated paths");
console.log("production cache purge: main-only, confirmed, bounded, and fails closed on partial Worker purge");

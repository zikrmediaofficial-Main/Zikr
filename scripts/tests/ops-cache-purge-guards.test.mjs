import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/ops-purge-paths.yml", "utf8");
assert.ok(workflow.includes("confirmation:"), "confirmation input must exist");
assert.ok(workflow.includes("PURGE_PRODUCTION_CACHE_PATHS"), "typed confirmation token must exist");
assert.ok(workflow.includes("if: github.ref == 'refs/heads/main' && inputs.confirmation == 'PURGE_PRODUCTION_CACHE_PATHS'"), "job must be main-only");
assert.ok(workflow.includes("environment: production"), "protected production environment must be required");
assert.ok(workflow.includes("between 1 and 20 non-empty comma-separated paths"), "path count must be bounded");
assert.ok(workflow.includes("Duplicate cache purge paths are not allowed"), "duplicate paths must be refused");
assert.ok(workflow.includes('segment === "." || segment === ".."'), "dot-segment paths must be refused");
assert.ok(workflow.includes("The edge purge will not run"), "an incomplete Worker acknowledgement must stop the edge purge");
assert.ok(workflow.includes("steps.paths.outputs.paths"), "both purge stages must consume validated paths");
assert.ok(workflow.includes('if [ "$requested" -ne "$expected" ]; then'), "the Worker must acknowledge every requested item");
assert.ok(!workflow.includes('[ "$purged" -ne "$expected" ]'), "a cache miss must not block a valid edge purge");
assert.ok(workflow.includes("cache misses are no-op"), "Worker cache misses must be treated as idempotent no-ops");
console.log("production cache purge: main-only, confirmed, bounded, and safe for Worker cache misses");

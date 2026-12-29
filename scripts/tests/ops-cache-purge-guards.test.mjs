import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/ops-purge-paths.yml", "utf8");
assert.match(workflow, /^  workflow_dispatch:\n    inputs:\n      confirmation:/m);
assert.match(workflow, /PURGE_PRODUCTION_CACHE_PATHS/);
assert.match(workflow, /^    if: github\\.ref == 'refs\\/heads\\/main' && inputs\\.confirmation == 'PURGE_PRODUCTION_CACHE_PATHS'$/m);
assert.match(workflow, /^    environment: production$/m);
assert.match(workflow, /between 1 and 20 non-empty comma-separated paths/);
assert.match(workflow, /Duplicate cache purge paths are not allowed/);
assert.match(workflow, /The edge purge will not run/);
assert.match(workflow, /steps\\.paths\\.outputs\\.paths/);
console.log("production cache purge: main-only, confirmed, bounded, and fails closed on partial Worker purge");

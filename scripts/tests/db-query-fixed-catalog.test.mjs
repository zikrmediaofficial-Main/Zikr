import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/db-query.yml", "utf8");
const retiredSupabaseProjectRef = ["zqtssvlv", "mkzeeyqghqfk"].join("");

// No free-form SQL or write bypass may return to production diagnostics.
assert.match(workflow, /query:\s*\n\s*description:[^\n]*pre-reviewed read-only/i);
assert.match(workflow, /type: choice/);
assert.match(workflow, /migration-status/);
assert.match(workflow, /statement-timeout/);
assert.match(workflow, /search-index-health/);
assert.doesNotMatch(workflow, /^\s+sql:\s*$/m);
assert.doesNotMatch(workflow, /allow_write|inputs\.sql/i);

// Production diagnostics are main-only and require typed confirmation
// plus the protected production environment.
assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
assert.match(workflow, /RUN_READ_ONLY_PRODUCTION_QUERY/);
assert.match(workflow, /environment: production/);
assert.match(workflow, /PROJECT_REF: ntflviervzcsrxndbpuk/);
assert.doesNotMatch(workflow, new RegExp(retiredSupabaseProjectRef));

// SQL is fixed in the workflow; inputs only select a catalogue entry.
assert.match(workflow, /SUPABASE_ACCESS_TOKEN: \$\{\{ secrets\.SUPABASE_ACCESS_TOKEN \}\}/);
assert.match(workflow, /database\/query/);

console.log("db-query fixed catalogue: arbitrary SQL and write bypass rejected");

import assert from "node:assert/strict";
import { buildInventory } from "../lib/db-inventory.mjs";

// There is no committed copy to compare against, on purpose: db-inventory.generated.json is
// derived from supabase/migrations and src/app/api, so a stored copy is a copy that goes stale,
// and comparing against it manufactured a conflict in every migration PR. This asserts the
// generator still produces a usable inventory instead.
const fresh = buildInventory();
assert.ok(Array.isArray(fresh.tables) && fresh.tables.length > 50, "inventory looks empty");
assert.ok(Array.isArray(fresh.routes) && fresh.routes.length > 20, "inventory has no routes");
assert.ok(fresh.tables.every((t) => t.rls), "every listed table has RLS");
assert.ok(
  fresh.tables.every((t) => typeof t.table === "string" && t.table.length > 0),
  "every table carries a name",
);
assert.ok(typeof fresh.migrationCount === "number" && fresh.migrationCount > 50, "the migration count is read");
assert.ok(
  fresh.routes.every((r) => typeof r.path === "string" && r.path.startsWith("/")),
  "every route carries a path",
);
console.log(`db-inventory generator: ${fresh.tables.length} tables, ${fresh.routes.length} routes, all valid`);

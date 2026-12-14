import { existsSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { buildInventory } from "./lib/db-inventory.mjs";

const target = "src/features/admin/omnis/db-inventory.generated.json";

/**
 * The public Worker build deletes src/features/admin before it builds, because that surface must
 * not ship there, and it reaches this generator through the `precf:build` hook. The inventory has
 * no reader in that build, so writing it can only fail on a directory that is deliberately gone,
 * which is how every deploy of main has failed since 00:57Z on 13 December.
 *
 * Where the admin surface exists the file is written exactly as before: the gate still generates
 * it, the page still imports it, and the test still proves the shape. A missing directory here
 * means only one thing, a build with no admin surface to describe.
 */
if (!existsSync(dirname(target))) {
  console.log(`db inventory skipped: ${dirname(target)} is not part of this build`);
  process.exit(0);
}

writeFileSync(target, JSON.stringify(buildInventory(), null, 1) + "\n");
console.log("db inventory written");

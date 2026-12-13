// The capture's page list comes from the route inventory, not from the baseline it replaces.
//
// Reading the list out of scripts/contrast-baseline.json meant the set could only hold the pages
// that existed when that file was written: a route added afterwards was invisible to the capture
// and therefore to the deploy net, permanently. These assertions pin the source and the exclusions
// so the list cannot quietly shrink back to a snapshot.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

const script = new URL("../contrast-pages.mjs", import.meta.url).pathname;
const inventory = JSON.parse(readFileSync(new URL("../../public/manus-routes.json", import.meta.url), "utf8"));
const all = (inventory.routes ?? []).map((route) => route.path);
const pages = execFileSync("node", [script], { encoding: "utf8" }).trim().split(",").filter(Boolean);
const report = JSON.parse(execFileSync("node", [script, "--json"], { encoding: "utf8" }));

test("the list is the route inventory, not a snapshot of the baseline", () => {
  assert.ok(pages.length > 100, `expected the whole public tree, got ${pages.length} pages`);
  // Every page in the list must exist in the inventory, and every non-excluded route must be in
  // the list. The second half is the one that catches a filter quietly dropping new routes.
  const fromInventory = new Set(all);
  for (const page of pages) assert.ok(fromInventory.has(page), `${page} is not in the route inventory`);
  const expected = all.filter(
    (path) => !path.startsWith("/api") && path !== "/admin" && !path.startsWith("/admin/") && !path.includes("[") && !path.includes(":"),
  );
  assert.deepEqual([...pages].sort(), expected.sort(), "every public non-dynamic route must be measured");
});

test("the exclusions are the three that cannot be measured", () => {
  for (const page of pages) {
    assert.ok(!page.startsWith("/api"), `${page} is an API route`);
    assert.ok(page !== "/admin" && !page.startsWith("/admin/"), `${page} belongs to the admin baseline`);
    assert.ok(!page.includes("[") && !page.includes(":"), `${page} is dynamic and has no single URL`);
  }
  // The inventory is a page inventory, so it may carry no API routes at all; the filter still has
  // to handle them, and the two exclusions that do occur must be counted rather than dropped.
  assert.ok(report.skipped.admin > 0 && report.skipped.dynamic > 0, "the report must count what it left out");
  assert.equal(report.skipped.api, all.filter((path) => path.startsWith("/api")).length, "API routes must be counted, not silently skipped");
});

test("the list is stable across runs", () => {
  const again = execFileSync("node", [script], { encoding: "utf8" }).trim();
  assert.equal(again, pages.join(","), "the same inventory must produce the same list");
});

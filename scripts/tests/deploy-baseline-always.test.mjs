// Deploy #6 on 2026-12-17 failed its admin contrast sweep and recorded no baseline at all: the
// baseline job carried `needs: [freshness, deploy]` with no `always()`, so a red deploy skipped it.
// Every admin sweep after that compared against an empty committed file, and the first sighting of
// a page read as a regression. A red deploy is exactly when a fresh baseline is worth having.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");
const at = workflow.indexOf("    needs: [freshness, deploy]");
assert.ok(at > 0, "the baseline job must still follow the deploy");
const job = workflow.slice(at, at + 900);

assert.match(job, /^ {4}if: always\(\) && needs\.freshness\.outputs\.stale != 'true'$/m, "the baseline job must run even when the deploy fails, or a red deploy leaves no baseline to compare against");
assert.ok(!/^ {4}if: needs\.freshness\.outputs\.stale != 'true'$/m.test(job), "the baseline job must not go back to a bare freshness condition, which skips it on every failed deploy");

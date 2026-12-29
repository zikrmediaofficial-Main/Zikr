import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shardRoutes } from "../lib/en-route-sharding.mjs";

const routes = Array.from({ length: 37 }, (_, index) => `/route-${String(index).padStart(2, "0")}`);
const shards = Array.from({ length: 7 }, (_, index) => shardRoutes(routes, { index, count: 7 }));

assert.equal(shards.length, 7);
assert.deepEqual(shards[0], routes.filter((_, index) => index % 7 === 0));
assert.deepEqual(shards[6], routes.filter((_, index) => index % 7 === 6));
assert.ok(shards.every((shard) => shard.length > 0 && shard.length <= 6));

const flattened = shards.flat();
assert.equal(flattened.length, routes.length, "every route must occur exactly once across the weekly cycle");
assert.equal(new Set(flattened).size, routes.length, "no route may occur in more than one shard");
assert.deepEqual([...flattened].sort(), routes, "the weekly shards must cover the exact original route set");

assert.deepEqual(shardRoutes([], { index: 0, count: 7 }), []);
assert.deepEqual(shardRoutes(["/one"], { index: 0, count: 7 }), ["/one"]);
assert.throws(() => shardRoutes(routes, { index: -1, count: 7 }), RangeError);
assert.throws(() => shardRoutes(routes, { index: 7, count: 7 }), RangeError);
assert.throws(() => shardRoutes(routes, { index: 0, count: 0 }), RangeError);

const workflow = readFileSync(".github/workflows/live-chrome-nightly.yml", "utf8");
assert.match(workflow, /date -u \+%u/, "the daily shard must be selected from the UTC weekday");
assert.match(workflow, /--shard-index "\$shard_index" --shard-count 7/, "the production audit must visit one of seven shards each day");
assert.match(workflow, /node scripts\/verify-live-chrome\.mjs/, "the small live production canary must remain enabled");

console.log("en-route-sharding: all production routes are split into seven deterministic, non-overlapping daily audits");

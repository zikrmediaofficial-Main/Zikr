/**
 * Deterministically split a sorted route list into non-overlapping audit shards.
 *
 * The live English-route audit reads production content and must stay against the real site.
 * Sharding spreads that read load across days without dropping routes from the weekly cycle.
 */
export function shardRoutes(routes, { index = 0, count = 1 } = {}) {
  if (!Array.isArray(routes)) throw new TypeError("routes must be an array");
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new RangeError("shard count must be a positive integer");
  }
  if (!Number.isSafeInteger(index) || index < 0 || index >= count) {
    throw new RangeError("shard index must be an integer from 0 through shard count - 1");
  }
  return routes.filter((_, position) => position % count === index);
}

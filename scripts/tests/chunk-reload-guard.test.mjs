import assert from "node:assert/strict";
import test from "node:test";
import { claimChunkReload, CHUNK_RELOAD_MARKER } from "../../src/lib/chunk-reload-guard.ts";

// The one-shot guard, exercised rather than read. Its whole purpose is the second call: a boundary that
// reloads whenever it sees a failed chunk loops forever when the reload lands on the same missing file,
// which is one 404 turned into a reload storm.
function withStorage(store) {
  globalThis.sessionStorage = store;
}

test("the first claim in a session wins and the second is refused", () => {
  const data = new Map();
  withStorage({
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, value),
  });
  assert.equal(claimChunkReload(), true, "the first attempt may reload");
  assert.equal(claimChunkReload(), false, "the second must not, or the boundary loops");
  assert.ok(data.has(CHUNK_RELOAD_MARKER), "the attempt is recorded where the next load can see it");
});

test("a session that already recorded an attempt refuses before touching storage again", () => {
  const writes = [];
  withStorage({
    getItem: () => "1750000000000",
    setItem: (key, value) => writes.push([key, value]),
  });
  assert.equal(claimChunkReload(), false);
  assert.deepEqual(writes, [], "a refused claim must not rewrite the marker");
});

test("no storage means no reload, because an unremembered attempt is a loop", () => {
  withStorage({
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  });
  assert.equal(claimChunkReload(), false);
});

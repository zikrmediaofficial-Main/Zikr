import assert from "node:assert/strict";
import test from "node:test";
import { claimChunkReload, chunkIdentity, CHUNK_RELOAD_MARKER } from "../../src/lib/chunk-reload-guard.ts";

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

test("a different chunk later in the session still gets its one attempt", () => {
  const data = new Map();
  withStorage({
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, value),
  });
  assert.equal(claimChunkReload("/_next/static/chunks/a.js"), true, "the first chunk may reload");
  assert.equal(claimChunkReload("/_next/static/chunks/a.js"), false, "the same chunk never reloads twice");
  assert.equal(claimChunkReload("/_next/static/chunks/b.js"), true, "a different chunk is a different failure");
});

test("chunkIdentity names the file when the message carries a URL, and null when it does not", () => {
  assert.equal(
    chunkIdentity(new Error("Failed to load chunk https://example.test/_next/static/chunks/abc.js")),
    "https://example.test/_next/static/chunks/abc.js",
  );
  assert.equal(chunkIdentity(new Error("ChunkLoadError: Loading chunk 4192 failed")), "4192");
  assert.equal(chunkIdentity(new Error("Importing a module script failed")), null);
  assert.equal(chunkIdentity(null), null);
});

test("an unnamed chunk falls back to the session key, which still prevents the loop", () => {
  const data = new Map();
  withStorage({
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, value),
  });
  assert.equal(claimChunkReload(null), true);
  assert.equal(claimChunkReload(null), false, "the fallback is one per session, not one per call");
  assert.ok(data.has(CHUNK_RELOAD_MARKER), "and it records under the session key");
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

// A chunk that cannot be fetched must recover by itself, once, and must not loop.
//
// The failure this covers: a page whose HTML is from one build and whose chunks are from
// another throws when the router imports a module that no longer exists. Next's boundary retry
// re-renders the same tree without refetching the module, so the reader stays on an error page.
// A reload refetches, but only if the stale copy is not served again, so the caches go and the
// worker is unregistered first.

import assert from "node:assert/strict";
import test from "node:test";

import {
  CHUNK_RECOVERY_FLAG,
  installChunkLoadRecovery,
  isChunkLoadFailure,
} from "../../src/lib/chunk-recovery.ts";

test("the messages a missing chunk actually produces are recognised", () => {
  const failures = [
    "Failed to fetch dynamically imported module: https://zikrmediaofficial.dpdns.org/_next/static/chunks/app/sections/page-abc.js",
    "Error loading dynamically imported module",
    "Loading chunk 4521 failed.",
    "ChunkLoadError: Loading chunk app/sections/page failed",
    "TypeError: Importing a module script failed.",
  ];
  for (const message of failures) {
    assert.equal(isChunkLoadFailure(message), true, message);
  }
  for (const message of ["", "Something else went wrong", "Hydration failed because the server rendered HTML didn't match"]) {
    assert.equal(isChunkLoadFailure(message), false, message);
  }
});

test("a script that fails to load is the case, and it only reaches a capture listener", async () => {
  const { host, state, fire, options } = makeHost();
  installChunkLoadRecovery(host);

  // A resource error has no message: the event is fired on the <script> element and does not
  // bubble, so the listener must be registered with capture.
  fire("error", { target: { tagName: "SCRIPT" } });
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.deepEqual(options.get("error"), { capture: true }, "the error listener must capture, or it never sees a failed script");
  assert.equal(state.reloads, 1, "a script that failed to load must recover");
});

function makeHost() {
  const listeners = new Map();
  const options = new Map();
  const state = {
    storage: new Map(),
    reloads: 0,
    deleted: [],
    unregistered: 0,
  };
  const host = {
    addEventListener(type, listener, opts) {
      listeners.set(type, listener);
      options.set(type, opts);
    },
    removeEventListener(type) {
      listeners.delete(type);
    },
    sessionStorage: {
      getItem: (key) => (state.storage.has(key) ? state.storage.get(key) : null),
      setItem: (key, value) => state.storage.set(key, value),
    },
    caches: {
      keys: async () => ["zikr-v17"],
      delete: async (name) => {
        state.deleted.push(name);
        return true;
      },
    },
    serviceWorker: {
      getRegistrations: async () => [{ unregister: async () => { state.unregistered += 1; return true; } }],
    },
    location: {
      reload: () => {
        state.reloads += 1;
      },
    },
  };
  const fire = (type, event) => listeners.get(type)?.(event);
  return { host, state, fire, listeners, options };
}

test("a chunk failure clears the caches, drops the worker and reloads once", async () => {
  const { host, state, fire } = makeHost();
  installChunkLoadRecovery(host);

  fire("error", { message: "Failed to fetch dynamically imported module: /_next/static/chunks/x.js" });
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.deepEqual(state.deleted, ["zikr-v17"], "the stale cache must go before the reload");
  assert.equal(state.unregistered, 1, "the worker must be dropped so the reload cannot be served stale");
  assert.equal(state.reloads, 1, "one reload");
  assert.equal(state.storage.get(CHUNK_RECOVERY_FLAG), "1", "the session flag must be set");
});

test("a second failure in the same session does not reload again", async () => {
  const { host, state, fire } = makeHost();
  installChunkLoadRecovery(host);

  fire("unhandledrejection", { reason: { message: "Loading chunk 12 failed" } });
  await new Promise((resolve) => setTimeout(resolve, 0));
  fire("unhandledrejection", { reason: { message: "Loading chunk 13 failed" } });
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(state.reloads, 1, "a loop of reloads is worse than the error page");
});

test("an asset that comes back as HTML instead of JavaScript is the same failure", () => {
  // The incident this was written for: a proxy answered a chunk request with an interstitial,
  // the parser choked on the "<", and the app died into the error boundary with a retry that
  // re-ran the same failing path.
  const failures = [
    "Uncaught SyntaxError: Unexpected token '<'",
    "Unexpected token <",
    "Failed to load module script: Expected a JavaScript module script but the server responded with a MIME type of \"text/html\".",
    "The MIME type of \"text/html\" is not executable.",
    "Response is not valid JavaScript",
  ];
  for (const message of failures) {
    assert.equal(isChunkLoadFailure(message), true, message);
  }
});

test("an unrelated error is left alone", async () => {
  const { host, state, fire } = makeHost();
  installChunkLoadRecovery(host);

  fire("error", { message: "Cannot read properties of undefined (reading 'x')" });
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(state.reloads, 0);
  assert.deepEqual(state.deleted, []);
});

test("with storage blocked it does not reload at all, because it cannot know it already tried", async () => {
  const { host, state, fire } = makeHost();
  host.sessionStorage = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  };
  installChunkLoadRecovery(host);

  fire("error", { message: "ChunkLoadError" });
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(state.reloads, 0);
});

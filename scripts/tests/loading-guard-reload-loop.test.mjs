import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Two addresses made about 11,900 requests in an hour, fetching the admin error chunk, the loading
// guard, a PWA icon and fonts. That is a browser reloading itself. A guard that reloads on a
// condition it cannot remember turns one stuck fallback into thousands of requests, which on a
// metered allowance is the difference between a bad afternoon and a suspended site.
const guard = readFileSync("public/loading-guard.js", "utf8");
const sw = readFileSync("src/components/layout/service-worker-register.tsx", "utf8");

test("the route fallback guard cannot reload twice in one document", () => {
  assert.match(guard, /var reloadedThisDocument = false;/);
  assert.match(guard, /reloadedThisDocument \|\|/);
  assert.match(guard, /reloadedThisDocument = true;/);
});

test("the guard refuses to reload when it cannot record that it did", () => {
  assert.match(guard, /function markReload\(\)[\s\S]{0,320}return false;/);
  assert.match(guard, /if \(!markReload\(\)\) \{[\s\S]{0,80}showRetry\(node\);/);
});

test("a resolved boundary is not read as a stalled stream", () => {
  assert.match(guard, /function fallback\(resolved\)/);
  assert.match(guard, /if \(!resolved && main\.querySelector\('template\[id\^="B:"\]'\)\) return main;/);
});

test("the service worker reload is capped across documents", () => {
  assert.match(sw, /zikr:sw-controller-reload-at/);
  assert.match(sw, /Date\.now\(\) - last < 10 \* 60 \* 1000/);
});

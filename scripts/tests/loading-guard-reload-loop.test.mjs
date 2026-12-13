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

// This used to assert a reload capped to once per ten minutes. Main went further in 31d2dfc9
// ("stop the request loop that cost a reader 12,769 requests in two hours"): a deploy must not
// reload a page the reader did not ask for at all, so there is no cap to assert and no reload to
// cap. The rule that survives is the stronger one, and it is what this checks now.
test("a deploy never reloads the page on its own", () => {
  const handler = sw.slice(sw.indexOf("const handleControllerChange"));
  const body = handler.slice(0, handler.indexOf("};") + 2);
  assert.ok(body.length > 0, "handleControllerChange must exist");
  assert.doesNotMatch(body, /location\.reload\(/, "controller change must not reload the page");
  assert.doesNotMatch(body, /zikr:sw-controller-reload-at/, "the reload cap is gone with the reload");
});

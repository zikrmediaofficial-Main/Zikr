// Which routes a deploy warms. The warm used to walk all 1701 routes on every deploy, and the
// hourly 504 peaks on 18 December (2764 at 06:00Z, 2369 at 07:00Z against a baseline of 1 to 600)
// landed on exactly the hours a full warm and five preview sweeps were running.
import assert from "node:assert/strict";
import { LANDING_ROUTES, routeForFile, selectRoutes } from "../ci/select-warm-routes.mjs";

const manifestRoutes = ["/", "/videos", "/videos/abc", "/quran", "/quran/1", "/admin/x", "/api/health", "/search"];

// A changed page warms its own route, and the landing pages always warm.
{
  const { routes, reason } = selectRoutes({ manifestRoutes, changedFiles: ["src/app/(ar)/videos/abc/page.tsx"] });
  assert.equal(reason, "selected");
  assert.ok(routes.includes("/videos/abc"), "the changed page is warmed");
  assert.ok(routes.includes("/"), "the front page is warmed on every deploy");
  assert.ok(!routes.includes("/quran/1"), "a page that changed nothing is not warmed");
}

// A dynamic route is not warmed by guesswork: there is no single URL to warm.
assert.equal(routeForFile("src/app/(ar)/quran/[id]/page.tsx"), null, "a dynamic route is left to its first visit");
assert.equal(routeForFile("src/app/(ar)/videos/abc/page.tsx"), "/videos/abc", "a static page maps to its route");
assert.equal(routeForFile("src/features/x/y.ts"), null, "a non-page file warms nothing");

// Admin, api and auth are never warmed, whatever the diff says.
{
  const { routes } = selectRoutes({ manifestRoutes, changedFiles: ["src/app/admin/x/page.tsx", "src/app/api/health/page.tsx"] });
  assert.ok(!routes.some((r) => r.startsWith("/admin") || r.startsWith("/api")), "admin and api are never warmed");
}

// An empty selection falls back to everything rather than warming nothing and saying it warmed.
{
  const { routes, reason } = selectRoutes({ manifestRoutes, changedFiles: [] });
  assert.equal(reason, "selected", "landing routes alone is still a selection");
  assert.deepEqual(routes.sort(), LANDING_ROUTES.filter((r) => manifestRoutes.includes(r)).sort());
}

// The cap holds on the fallback path too. A cap that only applies to the well-behaved path is a cap
// on paper, and 3701 routes reached a fifteen-minute step because the fallback returned everything.
{
  // No landing route in this manifest, so the selection really is empty and the fallback runs.
  const many = Array.from({ length: 50 }, (_, i) => `/videos/${i}`);
  const { routes, reason } = selectRoutes({ manifestRoutes: many, changedFiles: [], maxRoutes: 5 });
  assert.equal(reason, "empty-selection-capped", "an empty selection is still bounded");
  assert.equal(routes.length, 5, "and never returns more than the cap");
}

// A cap keeps the landing routes and never silently drops the front page.
{
  const many = ["/", "/videos", ...Array.from({ length: 50 }, (_, i) => `/videos/${i}`)];
  const changedFiles = Array.from({ length: 50 }, (_, i) => `src/app/(ar)/videos/${i}/page.tsx`);
  const { routes, reason } = selectRoutes({ manifestRoutes: many, changedFiles, maxRoutes: 5 });
  assert.equal(reason, "capped");
  assert.equal(routes.length, 5);
  assert.ok(routes.includes("/") && routes.includes("/videos"), "the cap never drops a landing route");
}

// The allowlist merges after the landing and changed routes, and a cap never reaches it first.
{
  const cacheableRoutes = ["/quran/1", "/videos/abc", "/admin/secret"];
  const { routes, cacheableKnown, cacheableWarmed } = selectRoutes({
    manifestRoutes,
    changedFiles: [],
    cacheableRoutes,
  });
  assert.ok(routes.includes("/quran/1"), "a cacheable detail page is warmed even though nothing changed");
  assert.ok(!routes.includes("/admin/secret"), "the allowlist cannot smuggle in a skipped path");
  assert.equal(cacheableKnown, 2, "only paths the manifest knows are counted as cacheable");
  assert.equal(cacheableWarmed, 2, "and both are warmed when the cap is not reached");
}

// A cap spends its budget on the landing routes first, then the allowlist in the order it was given,
// which is hubs before detail pages.
{
  const cacheableRoutes = ["/videos", "/quran/1", "/videos/abc"];
  const { routes, reason } = selectRoutes({ manifestRoutes, changedFiles: [], cacheableRoutes, maxRoutes: 5 });
  assert.equal(reason, "capped");
  assert.deepEqual(routes, ["/", "/videos", "/quran", "/search", "/quran/1"], "the cap keeps the landing routes and the first allowlist entry it was given");
}

console.log("warm-route-selection: ok - changed pages, landing routes and the cache allowlist warm, nothing else does");

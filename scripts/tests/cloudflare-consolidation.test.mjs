import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");
const parseJsonc = (source) => JSON.parse(source.replace(/^\s*\/\/.*$/gm, ""));
const main = parseJsonc(read("wrangler.jsonc"));
const gateway = parseJsonc(read("workers/queue-gateway/wrangler.jsonc"));
const admin = parseJsonc(read("wrangler.admin.jsonc"));
const allowedRouteWorkers = new Set([main.name, admin.name]);

assert.equal(main.d1_databases?.length, 1, "public Worker declares one D1 binding");
assert.equal(main.d1_databases[0].binding, "DB");
assert.equal(gateway.d1_databases?.length, 1);
assert.equal(gateway.d1_databases[0].binding, "DB");
assert.equal(main.d1_databases[0].database_id, gateway.d1_databases[0].database_id);

for (const path of [
  "src/lib/content-read-cache-d1.ts",
  "src/lib/cache-version-d1.ts",
  "scripts/tests/content-read-cache.test.ts",
  "scripts/tests/cache-version-d1.test.ts",
]) {
  const source = read(path);
  assert.doesNotMatch(source, /CACHE_DB/, path + " must not use the retired alias");
  assert.match(source, /\bDB\b/);
}

const deploy = read(".github/workflows/deploy-cloudflare.yml");
assert.match(deploy, /git merge-base --is-ancestor "\$\{GITHUB_SHA\}" refs\/remotes\/origin\/main/);
assert.match(deploy, /Could not fetch protected main history; refusing to deploy/);
assert.match(deploy, /environment: production/);

const pages = read(".github/workflows/pages-preview.yml");
assert.match(pages, /PUBLISH_STATIC_PREVIEW/);
assert.match(pages, /verify-public-assets-no-secret\.mjs \.open-next\/assets/);
assert.match(pages, /github\.ref == 'refs\/heads\/main'/);

for (const [path, job] of [
  [".github/workflows/deploy-serving-version.yml", "serving"],
  [".github/workflows/verify-deployed-commit.yml", "verify"],
  [".github/workflows/workers-quota-alert.yml", "quota"],
]) {
  assert.match(read(path), new RegExp("jobs:\\n  " + job + ":\\n    if: github\\.ref == 'refs/heads/main'\\n    environment: production"));
}
assert.match(read(".github/workflows/cf-analytics.yml"), /query:\n    if: github\.ref == 'refs\/heads\/main'/);

const startup = read(".github/workflows/startup-lab.yml");
assert.match(startup, /UPLOAD_INACTIVE_STARTUP_VERSIONS/);
assert.match(startup, /lab:\n    if: github\.ref == 'refs\/heads\/main'\n    environment: production/);
assert.doesNotMatch(startup.slice(0, startup.indexOf("permissions:")), /^  push:/m);
assert.match(read(".github/workflows/cron-worker-liveness.yml"), /liveness:\n    if: github\.ref == 'refs\/heads\/main'/);

// The checked-in route manifest is the reviewed snapshot of the live Zone. Reject
// duplicate patterns and same-Worker child patterns that are already covered by a broader route.
const routeManifest = JSON.parse(read("cloudflare/routes.manifest.json"));
assert.equal(routeManifest.zone, "zikrmediaofficial.dpdns.org");
const routes = routeManifest.routes;
assert.equal(routes.length, 51);
assert.equal(routes.filter((route) => route.scope === "preview").length, 49);
assert.equal(routes.filter((route) => route.scope === "production-admin").length, 2);
const routeKeys = new Set();
for (const route of routes) {
  const key = route.pattern + "::" + route.script;
  assert.ok(!routeKeys.has(key), "duplicate Cloudflare route: " + key);
  routeKeys.add(key);
  assert.ok(allowedRouteWorkers.has(route.script), "unexpected route target: " + route.script);
}
for (const broad of routes) {
  const hostEnd = broad.pattern.indexOf("/");
  const host = broad.pattern.slice(0, hostEnd);
  const broadPath = broad.pattern.slice(hostEnd);
  if (!broadPath.endsWith("*")) continue;
  const prefix = broadPath.slice(0, -1);
  for (const nested of routes) {
    if (nested === broad || nested.script !== broad.script) continue;
    const nestedHostEnd = nested.pattern.indexOf("/");
    const nestedHost = nested.pattern.slice(0, nestedHostEnd);
    const nestedPath = nested.pattern.slice(nestedHostEnd);
    assert.ok(
      nestedHost !== host || !nestedPath.startsWith(prefix) || nestedPath === broadPath,
      "redundant nested route " + nested.pattern + " is already covered by " + broad.pattern,
    );
  }
}

console.log("Cloudflare control-plane, single-D1-binding, and route-manifest contract passed");

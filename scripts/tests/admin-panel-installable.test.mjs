import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

// The admin panel is installable from the site itself. Two things must hold and must
// keep holding: the admin manifest is a real, standalone, admin-scoped manifest, and
// no admin route or admin data may ever be served from a cache.

const manifestPath = "public/admin.webmanifest";
assert.ok(existsSync(manifestPath), "the admin panel must ship a manifest at public/admin.webmanifest");

const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
assert.equal(manifest.display, "standalone", "the admin panel must open standalone, not in a browser tab");
assert.equal(manifest.scope, "/admin", "the admin manifest must be scoped to /admin so the public site keeps its own install");
assert.equal(manifest.start_url, "/admin", "the admin panel must start at /admin");
assert.equal(manifest.id, "/admin", "the admin manifest needs a stable id, otherwise the browser treats re-installs as a new app");
assert.equal(manifest.dir, "rtl", "the admin manifest must declare rtl");

const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
const sizes = new Set(icons.map(icon => icon.sizes));
assert.ok(sizes.has("192x192"), "installability needs a 192x192 icon");
assert.ok(sizes.has("512x512"), "installability needs a 512x512 icon");
assert.ok(
  icons.some(icon => icon.purpose === "maskable"),
  "Android masks the icon, so a maskable variant must be declared",
);
for (const icon of icons) {
  assert.ok(
    existsSync(`public${icon.src}`),
    `the admin manifest points at ${icon.src} but that file does not exist`,
  );
}

const adminLayout = stripComments(readFileSync("src/app/(ar)/admin/layout.tsx", "utf8"));
assert.ok(
  adminLayout.includes('manifest: "/admin.webmanifest"'),
  "the admin layout must link the admin manifest, not inherit the public one",
);

const siteManifestPath = "public/manifest.webmanifest";
assert.ok(existsSync(siteManifestPath), "the public site manifest must be shipped as a static public asset");
const siteManifest = JSON.parse(readFileSync(siteManifestPath, "utf8"));
assert.equal(siteManifest.scope, "/", "the public site manifest must keep the root scope");
assert.equal(siteManifest.start_url, "/?utm_source=pwa", "the public site manifest must keep its own start URL");
assert.notEqual(siteManifest.scope, manifest.scope, "the public site and admin installs must remain separate");

const serviceWorker = readFileSync("public/sw.js", "utf8");
const privatePrefixesLine = serviceWorker
  .split("\n")
  .find(line => line.includes("privatePrefixes"));
assert.ok(privatePrefixesLine, "sw.js must declare which prefixes are never cached");
for (const prefix of ['"/admin"', '"/api"', '"/auth"']) {
  assert.ok(
    privatePrefixesLine.includes(prefix),
    `sw.js must keep ${prefix} out of every cache, including the offline route cache`,
  );
}

console.log("Admin panel installable contract passed: standalone admin manifest, separate static public manifest, and no cached admin route.");

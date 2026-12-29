import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const manifestPath = join(root, "public", "manifest.webmanifest");
const nextMetadataRoute = join(root, "src", "app", "manifest.ts");
const rootDocumentPath = join(root, "src", "components", "layout", "root-document.tsx");

assert.ok(existsSync(manifestPath), "the PWA manifest must be shipped from public/ so the static asset layer can answer it");
assert.equal(existsSync(nextMetadataRoute), false, "do not keep a Next metadata route at the same URL; it invokes the Worker instead of the static asset layer");

const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const siteConfigSource = readFileSync(join(root, "src", "lib", "site.ts"), "utf8");
function siteConfigString(property) {
  const match = new RegExp(`\\b${property}:\\s*("(?:\\\\.|[^"])*")`).exec(siteConfigSource);
  assert.ok(match, `siteConfig.${property} must remain a string so the static manifest can stay in sync`);
  return JSON.parse(match[1]);
}
assert.equal(manifest.name, siteConfigString("name"), "the static manifest name must match siteConfig.name");
assert.equal(manifest.short_name, siteConfigString("shortName"), "the static manifest short name must match siteConfig.shortName");
assert.equal(manifest.description, siteConfigString("description"), "the static manifest description must match siteConfig.description");
assert.equal(manifest.dir, siteConfigString("dir"), "the static manifest direction must match siteConfig.dir");
assert.equal(manifest.name, "ZIKR | ذِكرٌ");
assert.equal(manifest.short_name, "ZIKR");
assert.equal(manifest.start_url, "/?utm_source=pwa");
assert.equal(manifest.scope, "/");
assert.equal(manifest.display, "standalone");
assert.equal(manifest.lang, "ar");
assert.equal(manifest.dir, "rtl");
assert.deepEqual(
  manifest.icons.map(({ src, sizes, purpose }) => ({ src, sizes, purpose })),
  [
    { src: "/icons/icon-192.png", sizes: "192x192", purpose: "any" },
    { src: "/icons/icon-512.png", sizes: "512x512", purpose: "any" },
    { src: "/icons/icon-512-maskable.png", sizes: "512x512", purpose: "maskable" },
  ],
);
assert.deepEqual(
  manifest.shortcuts.map(({ url }) => url),
  ["/quran", "/prayer-times", "/adhkar", "/wird"],
);

const projectIntegrity = readFileSync(join(root, "scripts", "verify-project-integrity.mjs"), "utf8");
assert.ok(projectIntegrity.includes("'public/manifest.webmanifest'"), "project integrity must require the shipped static manifest");
assert.ok(projectIntegrity.includes("requireText('public/manifest.webmanifest', ['short_name', 'icons'])"), "project integrity must validate the static manifest payload");
assert.ok(!projectIntegrity.includes("src/app/manifest.ts"), "project integrity must not require the removed Worker-backed route");

const mobileReadiness = readFileSync(join(root, "scripts", "verify-mobile-readiness.mjs"), "utf8");
assert.ok(mobileReadiness.includes('"public/manifest.webmanifest"'), "mobile readiness must require the same shipped static manifest");
assert.ok(!mobileReadiness.includes('"src/app/manifest.ts"'), "mobile readiness must not require a removed Next metadata route");

const rootDocument = readFileSync(rootDocumentPath, "utf8");
assert.match(rootDocument, /<link rel="manifest" href="\/manifest\.webmanifest"\s*\/>/);

console.log("PWA manifest: valid static public asset, linked from the root document, with no Worker metadata route.");

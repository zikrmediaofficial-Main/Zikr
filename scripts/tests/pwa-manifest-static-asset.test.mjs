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

const rootDocument = readFileSync(rootDocumentPath, "utf8");
assert.match(rootDocument, /<link rel="manifest" href="\/manifest\.webmanifest"\s*\/>/);

console.log("PWA manifest: valid static public asset, linked from the root document, with no Worker metadata route.");

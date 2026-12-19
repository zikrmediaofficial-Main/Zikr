#!/usr/bin/env node
/**
 * Prebuild the image sizes the layouts actually ask for, so no image request needs the Worker.
 *
 * Today every image goes through /_next/image, which runs the Next optimiser inside the Worker:
 * 8,499 requests on 13 Dec, second only to /auth/login, and each one an AVIF/WebP encode against a
 * 10ms CPU allowance. The zone does not cache Worker responses, so a reader pays an invocation per
 * image per view. An encode is an order of magnitude over that allowance, which is why this is the
 * first place to look when the Worker reports exceeded-resource failures at a quarter of its
 * request allowance.
 *
 * What this writes: for every image under the scanned directories, one WebP per width the layouts
 * use, named deterministically, plus a manifest the loader reads. The loader never invents a URL:
 * it looks the source up in the manifest and falls back to the original file, so a missing variant
 * degrades to today's bytes rather than to a broken image. A separate check fails the build when a
 * statically referenced image has no variants at all, which is the loud failure.
 *
 * Usage: node scripts/build-image-variants.mjs [--out public/image-variants] [--manifest src/lib/images/variant-manifest.json]
 */
import { mkdirSync, readdirSync, statSync, writeFileSync, existsSync } from "node:fs";
import { basename, dirname, extname, join, relative } from "node:path";

const args = process.argv.slice(2);
const argOf = (name, fallback) => {
  const at = args.indexOf(name);
  return at >= 0 && args[at + 1] ? args[at + 1] : fallback;
};

const OUT = argOf("--out", "public/image-variants");
const MANIFEST = argOf("--manifest", "src/lib/images/variant-manifest.json");
// The widths the layouts produce, from next.config deviceSizes/imageSizes. Kept here rather than
// imported so a config change that forgets this file shows up as a diff in the manifest.
const WIDTHS = [320, 390, 640, 750, 828, 1080, 1280, 1920];
// Every directory under public/ that carries raster images today, counted rather than guessed:
// video 28, tiyar 20, article-covers 11, work 8, branding 7, icons 5, promos 4, kids 3. The
// eleven clay-set plates used to be here: they are video source material, not site images, so
// they live in media/clay-sets/ and never reach a visitor. A directory added later without being listed here is caught by the contract test, which
// fails when a public image has no manifest entry.
const SOURCE_DIRS = [
  "public/video",
  "public/tiyar",
  "public/article-covers",
  "public/work",
  "public/branding",
  "public/icons",
  "public/promos",
  "public/kids",
];
const SOURCE_EXT = new Set([".webp", ".png", ".jpg", ".jpeg", ".avif"]);

let sharp;
try {
  ({ default: sharp } = await import("sharp"));
} catch {
  console.error(
    "[image-variants] sharp is not installed. It ships with Next; run this after install, or add it as a devDependency.",
  );
  process.exit(1);
}

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (SOURCE_EXT.has(extname(entry.name).toLowerCase())) out.push(full);
  }
  return out;
}

const sources = SOURCE_DIRS.flatMap((dir) => walk(dir));
const manifest = {};
let written = 0;
let skippedSmall = 0;
const failures = [];

for (const file of sources) {
  const webPath = "/" + relative("public", file).split("\\").join("/");
  const widths = [];
  let meta;
  try {
    meta = await sharp(file).metadata();
  } catch (error) {
    failures.push(`${webPath}: ${error.message}`);
    continue;
  }
  for (const width of WIDTHS) {
    if (!meta.width || width > meta.width) {
      // Never upscale: a variant wider than the source is bytes with no detail.
      skippedSmall += 1;
      continue;
    }
    const target = join(OUT, relative("public", dirname(file)), `${basename(file, extname(file))}-${width}.webp`);
    try {
      mkdirSync(dirname(target), { recursive: true });
      await sharp(file)
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: 78, effort: 5 })
        .toFile(target);
      widths.push(width);
      written += 1;
    } catch (error) {
      failures.push(`${webPath} @${width}: ${error.message}`);
    }
  }
  // Every source is recorded, even one too small to have any variant: the manifest is also the
  // coverage list the contract test checks, and a source that is silently absent is a source
  // nobody would notice had stopped being sized.
  manifest[webPath] = { widths, width: meta.width ?? null, height: meta.height ?? null };
}

mkdirSync(dirname(MANIFEST), { recursive: true });
writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + "\n", "utf8");

console.log(
  JSON.stringify(
    {
      sources: sources.length,
      variantsWritten: written,
      skippedBecauseWiderThanSource: skippedSmall,
      manifestEntries: Object.keys(manifest).length,
      manifest: MANIFEST,
      out: OUT,
      failures,
    },
    null,
    2,
  ),
);

if (failures.length) process.exitCode = 1;

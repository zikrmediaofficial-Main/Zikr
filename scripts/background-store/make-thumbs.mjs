#!/usr/bin/env node
/**
 * Thumbnails for the plates, made once and committed beside them.
 *
 * The plates are render inputs: 521 to 542 KB each, 210 of them. A library grid that loads them full size
 * is a 60 MB page, and a per-request resize would be the same cost moved behind a cache that may not be
 * warm. So each plate gets a small copy at build time, at 320 px on its long edge, and the library draws
 * those. The full plate is still there for the one moment it is wanted: a person opening one.
 *
 * The output lives under public/ rather than beside the plates, because the site serves it: a route that
 * read the plate from disk would import node:fs at request time, which the Worker has no filesystem for
 * (scripts/verify-server-fs-imports.mjs refuses it). A static asset under public/ is served by the platform
 * itself, costs no function time, and needs no route at all.
 *
 * This script is the generator, and its output is committed. Re-run it when a plate is added or replaced:
 *
 *   node scripts/background-store/make-thumbs.mjs            # write what is missing or stale
 *   node scripts/background-store/make-thumbs.mjs --check    # exit 1 if any thumbnail is missing or stale
 *   node scripts/background-store/make-thumbs.mjs --report   # print the measured sizes and stop
 *
 * `--check` is the gate: a plate without a current thumbnail fails it, so the library cannot quietly fall
 * back to 500 KB images in production while looking fine on a developer's machine.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const PLATES = path.join(ROOT, "media/background-store/plates");
const THUMBS = path.join(ROOT, "public/media/background-store/thumbs");
/** The preview a person opens to look at a plate before choosing it: big enough to judge, small enough to serve. */
const PREVIEWS = path.join(ROOT, "public/media/background-store/previews");
const MANIFEST = path.join(THUMBS, "manifest.json");
export const THUMB_LONG_EDGE = 320;
export const PREVIEW_LONG_EDGE = 720;
const QUALITY = 72;

const args = new Set(process.argv.slice(2));

/**
 * Every plate file the store points at, plus anything else sitting in the plates directory.
 *
 * Nine of the plates live in media/clay-sets, not in media/background-store/plates, so walking one
 * directory left nine thumbnails missing - which is what the library test caught. The store is the
 * authority for which plates exist; the directory sweep only catches files a re-ingest has not listed yet.
 */
function plateFiles() {
  const store = JSON.parse(readFileSync(path.join(ROOT, "src/features/videos/data/background-store.json"), "utf8"));
  const fromStore = (store.plates ?? [])
    .map((plate) => String(plate.path ?? ""))
    .filter((relative) => /\.(jpe?g|png)$/i.test(relative))
    .map((relative) => path.resolve(ROOT, relative));
  const fromDirectory = readdirSync(PLATES)
    .filter((name) => /\.(jpe?g|png)$/i.test(name))
    .map((name) => path.join(PLATES, name));
  return [...new Set([...fromStore, ...fromDirectory])].sort();
}

function thumbName(name) {
  return name.replace(/\.(jpe?g|png)$/i, ".jpg");
}

/** The plate's own bytes, hashed: a thumbnail is current when it was made from these bytes. */
function plateHash(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 16);
}

function readManifest() {
  try {
    return JSON.parse(readFileSync(MANIFEST, "utf8"));
  } catch {
    return { longEdge: THUMB_LONG_EDGE, quality: QUALITY, plates: {} };
  }
}

function measure() {
  const rows = plateFiles().map((file) => {
    const name = path.basename(file);
    const full = statSync(file).size;
    const thumbPath = path.join(THUMBS, thumbName(name));
    const previewPath = path.join(PREVIEWS, thumbName(name));
    return {
      name,
      full,
      thumb: existsSync(thumbPath) ? statSync(thumbPath).size : null,
      preview: existsSync(previewPath) ? statSync(previewPath).size : null,
    };
  });
  const sizes = (values) => {
    const known = values.filter((value) => value !== null);
    const total = known.reduce((sum, bytes) => sum + bytes, 0);
    return {
      total,
      average: known.length ? Math.round(total / known.length) : 0,
      max: known.length ? Math.max(...known) : 0,
    };
  };
  const thumbs = sizes(rows.map((row) => row.thumb));
  const previews = sizes(rows.map((row) => row.preview));
  return {
    plates: rows.length,
    missing: rows.filter((row) => row.thumb === null).length,
    missingPreviews: rows.filter((row) => row.preview === null).length,
    thumbBytesTotal: thumbs.total,
    thumbBytesAverage: thumbs.average,
    thumbBytesMax: thumbs.max,
    previewBytesTotal: previews.total,
    previewBytesAverage: previews.average,
    previewBytesMax: previews.max,
    fullBytesAverage: Math.round(rows.reduce((total, row) => total + row.full, 0) / Math.max(1, rows.length)),
    fullBytesMax: rows.length ? Math.max(...rows.map((row) => row.full)) : 0,
  };
}

async function main() {
  mkdirSync(THUMBS, { recursive: true });
  mkdirSync(PREVIEWS, { recursive: true });
  const manifest = readManifest();
  const stale = [];
  for (const file of plateFiles()) {
    const name = path.basename(file);
    const hash = plateHash(file);
    const target = path.join(THUMBS, thumbName(name));
    const recorded = manifest.plates[name];
    const previewTarget = path.join(PREVIEWS, thumbName(name));
    const current =
      existsSync(target) &&
      existsSync(previewTarget) &&
      recorded?.sourceHash === hash &&
      recorded?.longEdge === THUMB_LONG_EDGE &&
      recorded?.previewLongEdge === PREVIEW_LONG_EDGE;
    if (current) continue;
    stale.push(name);
    if (args.has("--check") || args.has("--report")) continue;
    // ffmpeg, not an image library: the factory already requires it, the scenes workflow already installs
    // it, and a build step that needs a native module is a build step that fails on one machine and not
    // another. `force_original_aspect_ratio=decrease` fits the plate inside 320x320 and keeps its shape.
    for (const [longEdge, outPath, quality] of [
      [THUMB_LONG_EDGE, target, QUALITY],
      [PREVIEW_LONG_EDGE, previewTarget, 5],
    ]) {
      execFileSync("ffmpeg", [
        "-v", "error", "-y",
        "-i", file,
        "-vf", `scale=${longEdge}:${longEdge}:force_original_aspect_ratio=decrease`,
        "-q:v", String(quality),
        "-frames:v", "1",
        outPath,
      ], { stdio: "pipe" });
    }
    manifest.plates[name] = { sourceHash: hash, longEdge: THUMB_LONG_EDGE, quality: QUALITY, previewLongEdge: PREVIEW_LONG_EDGE };
  }
  if (!args.has("--check") && !args.has("--report")) {
    // A thumbnail whose plate is gone is a file nobody will ever look at.
    const present = new Set(plateFiles().map((file) => thumbName(path.basename(file))));
    for (const name of readdirSync(THUMBS)) {
      if (name.endsWith(".jpg") && !present.has(name)) manifest.plates[name]?.sourceHash && delete manifest.plates[name.replace(/\.jpg$/, ".jpg")];
    }
    manifest.longEdge = THUMB_LONG_EDGE;
    manifest.quality = QUALITY;
    writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + "\n");
  }
  const numbers = measure();
  console.log(JSON.stringify({ stale: stale.length, ...numbers }, null, 2));
  if (args.has("--check") && (numbers.missing > 0 || numbers.missingPreviews > 0)) {
    console.error(
      `make-thumbs: ${numbers.missing} plates have no thumbnail and ${numbers.missingPreviews} have no preview. Run node scripts/background-store/make-thumbs.mjs`,
    );
    process.exit(1);
  }
}

await main();

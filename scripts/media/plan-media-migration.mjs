#!/usr/bin/env node
/**
 * Plan the move off Cloudinary delivery, by measuring the assets rather than estimating them.
 *
 * The account restricts around 25 December. When it does, every video, thumbnail and media row
 * stops working until the cycle resets, so delivery has to move somewhere free before then. This
 * script produces the list that move needs and nothing else: every Cloudinary URL the project
 * references, what it actually weighs, what kind of asset it is, and the key it would carry at the
 * destination.
 *
 * It never uploads, never rewrites and never deletes. A plan you can read and diff is the point:
 * the size of the job, the files too big for one destination or the other, and the URLs that are
 * fixtures rather than assets (they 404, and migrating them would be migrating a typo).
 *
 *   node scripts/media/plan-media-migration.mjs [--rows rows.json] [--out media-migration.json]
 *
 * `--rows` takes a JSON array of URL strings, or of objects with any of video_url / url / poster_url
 * / thumbnail_url, from the database lane. Rows are the superset: a row can reference an asset no
 * source file mentions, and those are exactly the ones a source-only sweep misses.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const argOf = (name, fallback) => {
  const at = args.indexOf(name);
  return at >= 0 && args[at + 1] ? args[at + 1] : fallback;
};
const OUT = argOf("--out", "media-migration.json");
const ROWS = argOf("--rows", null);
const ROOT = process.cwd();

const SCAN_EXT = new Set([".ts", ".tsx", ".js", ".mjs", ".json", ".md"]);
const SKIP_DIR = new Set(["node_modules", ".git", ".next", ".open-next", "out", "dist", "coverage"]);

/** Every file the project ships, walked once. */
function walk(dir, acc = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIR.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else if (SCAN_EXT.has(path.extname(entry.name))) acc.push(full);
  }
  return acc;
}

const URL_RE = /https?:\/\/res\.cloudinary\.com\/[A-Za-z0-9_.\-/%]+/g;

const found = new Map(); // url -> Set of "file:line"
for (const file of walk(ROOT)) {
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    continue;
  }
  if (!text.includes("res.cloudinary.com")) continue;
  for (const match of text.matchAll(URL_RE)) {
    const url = match[0].replace(/[),.;]+$/, "");
    if (!found.has(url)) found.set(url, new Set());
    found.get(url).add(path.relative(ROOT, file));
  }
}

/** URLs from the database lane, which knows about rows no source file mentions. */
let rowUrls = 0;
if (ROWS) {
  const rows = JSON.parse(readFileSync(ROWS, "utf8"));
  const KEYS = ["video_url", "url", "poster_url", "thumbnail_url", "media_url", "src", "audio_url"];
  for (const row of Array.isArray(rows) ? rows : []) {
    const values = typeof row === "string" ? [row] : KEYS.flatMap((k) => (typeof row[k] === "string" ? [row[k]] : []));
    for (const value of values) {
      if (!value.startsWith("https://res.cloudinary.com/")) continue;
      rowUrls += 1;
      if (!found.has(value)) found.set(value, new Set());
      found.get(value).add("supabase:row");
    }
  }
}

const AUDIO_EXT = new Set(["mp3", "wav", "ogg", "m4a", "aac", "flac"]);

/**
 * Split a Cloudinary delivery URL into the parts the destination needs.
 * The path is /<cloud>/<resource>/<type>/[transformations/][v<version>/]<public id>.<ext>; the
 * public id is the identity, everything before it is a delivery decision we are replacing.
 */
function parse(url) {
  const u = new URL(url);
  const segments = u.pathname.split("/").filter(Boolean);
  const [, resource, type, ...rest] = segments;
  const versionAt = rest.findIndex((s) => /^v\d+$/.test(s));
  const withoutVersion = versionAt >= 0 ? rest.slice(versionAt + 1) : rest;
  const transformations = versionAt > 0 ? rest.slice(0, versionAt) : versionAt === 0 ? [] : rest.slice(0, -1);
  const fileName = withoutVersion.join("/");
  const ext = path.extname(fileName).replace(".", "").toLowerCase();
  const publicId = fileName.replace(/\.[^.]+$/, "");
  const kind = AUDIO_EXT.has(ext) ? "audio" : resource === "image" ? "image" : "video";
  return { cloud: segments[0], resource, type, transformations, publicId, ext, kind, fileName };
}

function head(url) {
  try {
    const out = execFileSync(
      "curl",
      ["-sS", "-I", "-L", "--max-time", "25", "-A", "ZikrMediaPlan/1.0", url],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    );
    const status = Number((out.match(/^HTTP\/[\d.]+ (\d{3})/m) || [])[1] || 0);
    const bytes = Number((out.match(/^content-length:\s*(\d+)/im) || [])[1] || 0);
    const type = ((out.match(/^content-type:\s*([^\r\n]+)/im) || [])[1] || "").trim();
    return { status, bytes, contentType: type };
  } catch {
    return { status: 0, bytes: 0, contentType: "" };
  }
}

const assets = [];
for (const [url, sources] of found) {
  const parts = parse(url);
  const probe = head(url);
  assets.push({
    url,
    ...parts,
    ...probe,
    referencedBy: [...sources].sort(),
    // A row that only exists in the database still has to move; a 404 is a fixture, not an asset.
    role: sources.has("supabase:row") ? "row" : "source",
    destinationKey: `${parts.kind}/${parts.publicId}.${parts.ext}`,
  });
}

const live = assets.filter((a) => a.status === 200);
const dead = assets.filter((a) => a.status !== 200);
const totalBytes = live.reduce((t, a) => t + a.bytes, 0);
const byKind = {};
for (const a of live) {
  byKind[a.kind] = byKind[a.kind] || { count: 0, bytes: 0 };
  byKind[a.kind].count += 1;
  byKind[a.kind].bytes += a.bytes;
}

/** A destination can be a Worker asset (25 MiB cap) or R2 (no practical cap). Say which fits. */
const WORKER_ASSET_LIMIT = 25 * 1024 * 1024;
const overWorkerLimit = live.filter((a) => a.bytes > WORKER_ASSET_LIMIT);
const transformed = live.filter((a) => a.transformations.length > 0);

const plan = {
  generatedAt: new Date().toISOString(),
  cloud: [...new Set(assets.map((a) => a.cloud))],
  summary: {
    urlsFound: assets.length,
    rowUrls,
    live: live.length,
    dead: dead.length,
    totalBytes,
    totalMB: Math.round((totalBytes / 1e6) * 10) / 10,
    byKind,
    overWorkerAssetLimit: overWorkerLimit.length,
    overWorkerAssetLimitBytes: overWorkerLimit.reduce((t, a) => t + a.bytes, 0),
    withTransformations: transformed.length,
  },
  assets: assets.sort((a, b) => b.bytes - a.bytes),
};

writeFileSync(OUT, `${JSON.stringify(plan, null, 2)}\n`);

console.log(`urls found: ${assets.length} (${rowUrls} from rows)`);
console.log(`live: ${live.length}   dead/fixture: ${dead.length}   total: ${plan.summary.totalMB} MB`);
for (const [kind, v] of Object.entries(byKind)) {
  console.log(`  ${kind.padEnd(6)} ${String(v.count).padStart(3)}  ${(v.bytes / 1e6).toFixed(1)} MB`);
}
console.log(`over the 25 MiB Worker-asset cap: ${overWorkerLimit.length} (${(plan.summary.overWorkerAssetLimitBytes / 1e6).toFixed(1)} MB)`);
for (const a of overWorkerLimit) console.log(`  ${(a.bytes / 1e6).toFixed(1)} MB  ${a.destinationKey}`);
console.log(`carrying Cloudinary transformations: ${transformed.length}`);
for (const a of transformed) console.log(`  ${a.transformations.join("/")}  ${a.destinationKey}`);
console.log(`dead (not migrated): ${dead.length}`);
for (const a of dead) console.log(`  ${a.status}  ${a.url.slice(0, 110)}`);
console.log(`\nplan written to ${OUT}`);

/**
 * No single file we upload may exceed the host's per-file limit.
 *
 * Cloudflare Pages and Workers static assets both refuse a file over 25 MiB, and they refuse it
 * at upload, which means the first thing that notices is a preview build or a deploy. On
 * 2026-12-19 that is exactly what happened: an automated content refresh (#1149) grew
 * public/offline-content/v1/hadith.json from 13.1 MiB to 96.1 MiB, merged with the advisory
 * Pages check red, and every Pages build and the deploy on that commit failed on
 * "Pages only supports files up to 25 MiB in size".
 *
 * The assertion belongs on the path that is already required, so it runs in the Quality Gate,
 * costs seconds, and is deterministic. It reads the directories that actually get uploaded and
 * covers generated files as well as committed ones.
 *
 *   node scripts/check-upload-asset-sizes.mjs
 *   node scripts/check-upload-asset-sizes.mjs --roots public,.open-next/assets --limit-mib 25
 */
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = args.indexOf(name);
  return i === -1 ? fallback : args[i + 1];
};

/** The directories that end up in the uploaded asset set. Missing ones are skipped: the gate
 *  runs before a Worker build, and a root that does not exist is not a failure. */
const roots = argOf("--roots", "public,.open-next/assets,.next/static")
  .split(",")
  .map((root) => root.trim())
  .filter(Boolean);
const limitMib = Number(argOf("--limit-mib", "25"));
if (!Number.isFinite(limitMib) || limitMib <= 0) {
  console.error(`--limit-mib must be a positive number, got '${argOf("--limit-mib", "")}'`);
  process.exit(2);
}
const limitBytes = Math.round(limitMib * 1024 * 1024);

function walk(dir, out) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) walk(path, out);
    else out.push({ path, size: stat.size });
  }
}

const files = [];
const seenRoots = [];
for (const root of roots) {
  let stat;
  try {
    stat = statSync(root);
  } catch {
    continue;
  }
  if (!stat.isDirectory()) continue;
  seenRoots.push(root);
  walk(root, files);
}

if (seenRoots.length === 0) {
  // Not a pass: a guard that found nothing to check has not checked anything.
  console.error(
    `No upload root exists (${roots.join(", ")}). This check cannot vouch for assets it never read.`,
  );
  process.exit(1);
}

const over = files
  .filter((file) => file.size > limitBytes)
  .sort((a, b) => b.size - a.size);
const largest = files.reduce((best, file) => (file.size > (best?.size ?? -1) ? file : best), null);
const mib = (bytes) => `${(bytes / 1048576).toFixed(1)} MiB`;

if (over.length > 0) {
  for (const file of over) {
    console.error(
      `::error file=${file.path}::${file.path} is ${mib(file.size)}, over the ${limitMib} MiB per-file limit. The host refuses the upload, so this build cannot ship. Split or compress the file, or stop publishing it as a static asset.`,
    );
  }
  console.error(
    `Upload asset size check failed: ${over.length} file(s) over ${limitMib} MiB in ${seenRoots.join(", ")}.`,
  );
  process.exit(1);
}

console.log(
  `Upload asset size check passed: ${files.length} file(s) across ${seenRoots.join(", ")}, largest ${largest.path} at ${mib(largest.size)} (limit ${limitMib} MiB per file).`,
);

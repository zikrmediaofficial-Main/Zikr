#!/usr/bin/env node
/**
 * The admin pages this deploy measures, as a rotating slice of the full list.
 *
 * The admin sweep takes about ten minutes across 17 pages and 3,353 elements, against roughly two
 * minutes for the public sweep over the same pages, because admin pages are element-dense rather
 * than numerous. On 2026-12-18 that cost was paid by every deploy, and a gate everybody waits on is
 * a gate people route around.
 *
 * So each deploy measures a slice, chosen by run number so consecutive deploys cover different
 * pages, and every page comes round again within a few deploys. The full list is still measured on
 * demand by contrast-nightly.yml, which has no schedule on purpose: a cron that silently misses days
 * looks like a backstop and stops anyone checking for one.
 *
 * Usage: node scripts/contrast-admin-pages-for-deploy.mjs [--size 6] [--rotation 7]
 * Prints a comma-separated list, or nothing when the slice is the whole list.
 */
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 && args[index + 1] !== undefined ? args[index + 1] : fallback;
};

const pages = JSON.parse(readFileSync("scripts/contrast-admin-pages.json", "utf8")).pages ?? [];
const size = Math.max(1, Number(arg("size", process.env.ADMIN_SWEEP_SLICE ?? "6")));
// Run number rather than the clock: two deploys of the same commit should measure the same pages,
// and consecutive runs should not.
const rotation = Number(arg("rotation", process.env.GITHUB_RUN_NUMBER ?? "0")) || 0;

if (pages.length <= size) {
  process.stdout.write(pages.join(","));
  process.exit(0);
}

const slices = Math.ceil(pages.length / size);
const start = (rotation % slices) * size;
const slice = pages.slice(start, start + size);
process.stderr.write(
  `[contrast-admin] slice ${(rotation % slices) + 1}/${slices} of ${pages.length} pages, ` +
    `${size} per deploy; the full list is contrast-nightly.yml on demand\n`,
);
process.stdout.write(slice.join(","));

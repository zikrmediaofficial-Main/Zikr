#!/usr/bin/env node
/**
 * Turn a sweep artifact into the baseline the pull-request gate measures against.
 *
 * The baseline used to be written inline in the nightly workflow, which meant the deploy could
 * not write one without copying the node snippet. It lives here so both callers produce the same
 * file: the nightly (now a backup) and the deploy (now the mechanism).
 *
 * The per-element `ratios` map is what makes the element-level gate possible. Without it the gate
 * falls back to comparing page totals, and a total follows the element set a build happened to
 * render as much as it follows a colour change: on 2026-12-13 two unrelated branches reported the
 * same deltas on the same pages down to the element counts.
 *
 * Usage: node scripts/write-contrast-baseline.mjs --sweep /tmp/contrast-live.json --out /tmp/contrast-baseline.json
 */
import { readFileSync, writeFileSync } from "node:fs";

function arg(name, fallback) {
  const index = process.argv.indexOf("--" + name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const sweepPath = arg("sweep");
const outPath = arg("out");
const source = arg("source", "live");
if (!sweepPath || !outPath) {
  console.error("[contrast-baseline] need --sweep <sweep.json> --out <baseline.json>");
  process.exit(2);
}

const sweep = JSON.parse(readFileSync(sweepPath, "utf8"));
if (!Array.isArray(sweep.pages)) {
  // A baseline is not a sweep: its pages are an object of totals and it carries no per-element
  // data. Refusing loudly beats writing a baseline with zero pages and calling it a measurement.
  console.error(`[contrast-baseline] ${sweepPath} is not a sweep artifact (pages is ${typeof sweep.pages}, not an array)`);
  process.exit(2);
}
const pages = {};
const elements = {};
const axe = {};
const ratios = {};

for (const page of sweep.pages ?? []) {
  if (!page || typeof page.path !== "string") continue;
  pages[page.path] = page.below;
  elements[page.path] = page.elements;
  if (typeof page.axeBelow === "number") axe[page.path] = page.axeBelow;
  // A page the sweep could not render has no ratios, and an empty list would read as "nothing
  // was below the floor" to the gate. Leave it out so the page falls back to the count rule.
  if (Array.isArray(page.elementRatios) && page.elementRatios.length > 0) {
    ratios[page.path] = page.elementRatios.map(({ key, ratio, pixelRatio, threshold, large, bg }) => ({
      key,
      ratio,
      pixelRatio,
      threshold,
      large,
      // The surface this ratio was measured against, so a later delta can say whether the
      // backdrop moved. Older baselines have no bg and the gate says "not recorded" for them.
      ...(Array.isArray(bg) ? { bg } : {}),
    }));
  }
}

const baseline = {
  measuredAt: new Date().toISOString(),
  source,
  floor: sweep.floor,
  pages,
  elements,
  axe,
  ratios,
};
writeFileSync(outPath, JSON.stringify(baseline, null, 2) + "\n");
console.log(
  `[contrast-baseline] ${Object.keys(pages).length} pages, ${Object.keys(ratios).length} with per-element ratios -> ${outPath}`,
);

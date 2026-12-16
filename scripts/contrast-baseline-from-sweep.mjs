#!/usr/bin/env node
/**
 * Turn a contrast sweep into the baseline shape contrast-gate.mjs reads.
 *
 * The deploy net compares the build that just shipped against the sweep the last successful
 * deploy recorded of its own build, so both sides of the comparison are measured the same way
 * in a runner. The committed baseline was measured once from a page the bot guard had reduced
 * to eight elements, which made every page look like a regression against nothing.
 *
 * Usage: node scripts/contrast-baseline-from-sweep.mjs --in <sweep.json> --out <baseline.json>
 */
import { readFileSync, writeFileSync } from "node:fs";

function arg(name) {
  const index = process.argv.indexOf("--" + name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const inPath = arg("in");
const outPath = arg("out");
if (!inPath || !outPath) {
  console.error("usage: contrast-baseline-from-sweep.mjs --in <sweep.json> --out <baseline.json>");
  process.exit(2);
}

const sweep = JSON.parse(readFileSync(inPath, "utf8"));
const pages = {};
const elements = {};
const axe = {};
const unmeasured = [];

for (const page of sweep.pages ?? []) {
  // A page the sweep could not read is carried as unmeasured, never as a baseline of zero:
  // zero would make every later run on that page pass against nothing.
  if (page.unmeasured) {
    unmeasured.push({ path: page.path, error: page.error ?? null });
    continue;
  }
  pages[page.path] = page.below;
  elements[page.path] = page.elements;
  if (typeof page.axeBelow === "number") axe[page.path] = page.axeBelow;
}
for (const entry of sweep.unmeasured ?? []) {
  if (!unmeasured.some((item) => item.path === entry.path)) {
    unmeasured.push({ path: entry.path, error: entry.error ?? null });
  }
}

writeFileSync(
  outPath,
  JSON.stringify({ floor: sweep.floor ?? 4.5, pages, elements, axe, unmeasured }, null, 2) + "\n",
  "utf8",
);
console.log(
  `[contrast-baseline] wrote ${Object.keys(pages).length} measured page(s) and ${unmeasured.length} unmeasured page(s) to ${outPath}`,
);

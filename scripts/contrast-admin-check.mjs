#!/usr/bin/env node
/**
 * Contrast check for an admin screen, measured from a real screenshot.
 *
 * Why this exists next to contrast-sweep.mjs: the sweep navigates a page and collects the
 * text boxes itself, which needs the page to answer an anonymous visitor. Every admin
 * screen answers the login page instead, so no admin screen has ever been in a list the
 * sweep could measure. This script takes the same measurement — the shared code in
 * contrast-pixels.mjs, so the arithmetic is identical — from a screenshot of the signed-in
 * page plus the boxes that page reported, which is what the agent can capture through the
 * cloud browser.
 *
 * Usage:
 *   node scripts/contrast-admin-check.mjs --image shot.png --boxes boxes.json \
 *     --path /admin/health --floor 4.5 --json-out scripts/contrast-admin-baseline.json
 *
 * boxes.json: [{ "label": "data-read card value", "text": "تعمل", "x": 0, "y": 0, "w": 0, "h": 0 }]
 * Coordinates are CSS pixels of the page as captured; capture at deviceScaleFactor 1.
 *
 * Exits 1 when any box measures below the floor, so it can be a required check.
 */
import { readFileSync, writeFileSync } from "node:fs";

import { PNG } from "pngjs";

import { measureBox } from "./contrast-pixels.mjs";

function arg(name, fallback) {
  const index = process.argv.indexOf("--" + name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const IMAGE = arg("image");
const BOXES = arg("boxes");
const PAGE = arg("path", "");
const FLOOR = Number(arg("floor", process.env.ADMIN_CONTRAST_FLOOR ?? "4.5"));
const JSON_OUT = arg("json-out");

if (!IMAGE || !BOXES) {
  console.error("[contrast:admin] need --image and --boxes");
  process.exit(2);
}

const png = PNG.sync.read(readFileSync(IMAGE));
const boxes = JSON.parse(readFileSync(BOXES, "utf8"));
if (!Array.isArray(boxes) || boxes.length === 0) {
  console.error("[contrast:admin] the boxes file names no elements, so nothing would be measured");
  process.exit(2);
}

const results = [];
let failures = 0;
for (const box of boxes) {
  const sample = measureBox(png, box);
  if (!sample) {
    console.error(`[contrast:admin] ${box.label}: the box falls outside the image, so it was not measured`);
    failures += 1;
    continue;
  }
  const ratio = Number(sample.ratio.toFixed(2));
  results.push({ label: box.label, text: box.text ?? "", ratio, fg: sample.fg, bg: sample.bg });
  const verdict = ratio < FLOOR ? "BELOW" : "ok";
  console.log(`[contrast:admin] ${verdict} ${ratio}:1  ${box.label}  fg rgb(${sample.fg.join(",")}) on rgb(${sample.bg.join(",")})`);
  if (ratio < FLOOR) failures += 1;
}

if (JSON_OUT) {
  writeFileSync(
    JSON_OUT,
    JSON.stringify(
      {
        floor: FLOOR,
        note:
          "Measured from a signed-in screenshot with scripts/contrast-admin-check.mjs, which uses the same measurement as contrast-sweep.mjs. The sweep cannot reach these pages until it can carry a session.",
        pages: { ...(JSON_OUT.includes("baseline") ? readExisting(JSON_OUT) : {}), [PAGE || "unknown"]: results },
      },
      null,
      2,
    ) + "\n",
  );
}

function readExisting(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8")).pages ?? {};
  } catch {
    return {};
  }
}

if (failures > 0) {
  console.error(`[contrast:admin] FAILED: ${failures} of ${boxes.length} measured elements are below ${FLOOR}:1`);
  process.exit(1);
}
console.log(`[contrast:admin] ok: ${boxes.length} elements on ${PAGE || "the page"} at or above ${FLOOR}:1`);

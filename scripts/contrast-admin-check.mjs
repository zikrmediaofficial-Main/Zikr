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
 * Two sets, measured and reported separately, because they answer different questions.
 *
 * The AA set is every enabled element: it must reach the floor (4.5:1 by default) and it is what the
 * gate has always meant. The disabled set is every inactive control. WCAG 1.4.3 exempts inactive
 * components, so they cannot fail the AA gate, but exempt from failing is not the same as unmeasured:
 * this script used to skip anything below 0.9 opacity, which silently excluded every disabled button
 * from every "all elements at or above 4.5:1" report it ever printed. The number was true about a
 * subset and was reported as if it were about the page.
 *
 * So disabled controls are measured now and printed on the same line as the pass, with their own floor
 * (3:1 by default, the non-text/UI floor). Below it, the control stops reading as a control, which is a
 * discoverability defect rather than a contrast one, and it fails with its own message so the two
 * failures can never be confused.
 *
 * Exits 1 when any enabled box is below the floor, or when any disabled box is below the disabled floor.
 */
import { readFileSync, writeFileSync } from "node:fs";

import { PNG } from "pngjs";

import { measureBox } from "./contrast-pixels.mjs";
import { AA_FLOOR, DISABLED_FLOOR, MEASUREMENT_RULES_VERSION } from "./contrast/measurement-rules.mjs";

function arg(name, fallback) {
  const index = process.argv.indexOf("--" + name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const IMAGE = arg("image");
const BOXES = arg("boxes");
const PAGE = arg("path", "");
const FLOOR = Number(arg("floor", process.env.ADMIN_CONTRAST_FLOOR ?? String(AA_FLOOR)));
const DISABLED_AT = Number(arg("disabled-floor", process.env.ADMIN_DISABLED_CONTRAST_FLOOR ?? String(DISABLED_FLOOR)));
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

// A capture with a modal open measures the modal. The backdrop dims everything behind it, so those
// elements' pixels are not their own colours any more and measuring them would report failures that exist
// only in the capture. The count left behind is printed, never dropped silently.
const inDialog = boxes.filter((box) => box.inDialog === true);
const measured = inDialog.length > 0 ? inDialog : boxes;
const behindModal = boxes.length - measured.length;

const results = [];
const disabledResults = [];
const noGlyph = [];
const skipped = [];
let failures = 0;
let disabledFailures = 0;
for (const box of measured) {
  const sample = measureBox(png, box);
  if (!sample) {
    console.error(`[contrast:admin] ${box.label}: the box falls outside the image, so it was not measured`);
    failures += 1;
    continue;
  }
  // An element invisible on purpose is not a contrast subject, and the skip is printed rather than
  // applied in silence, so the next reader can see what was left out and disagree with it.
  if ((box.w ?? 0) <= 2 || (box.h ?? 0) <= 2) {
    skipped.push({ label: box.label, reason: `box is ${box.w}x${box.h}, too small to hold a reading` });
    continue;
  }
  if (sample.noGlyph) {
    // The sampler found no ink in the box. That is not a pass and not a failure: it is a refusal,
    // and it is never recorded. Printing it is the point - a silent skip and a silent pass look
    // the same in a baseline.
    noGlyph.push({ label: box.label, text: box.text ?? "", bg: sample.bg });
    console.log(`[contrast:admin] NO-GLYPH  ${box.label}${box.text ? ` «${String(box.text).slice(0, 40)}»` : ""}  the box holds one colour rgb(${sample.bg.join(",")}); nothing was measured`);
    continue;
  }
  const ratio = Number(sample.ratio.toFixed(2));
  const isDisabled = box.disabled === true;
  const floor = isDisabled ? DISABLED_AT : FLOOR;
  const record = { label: box.label, text: box.text ?? "", ratio, fg: sample.fg, bg: sample.bg, disabled: isDisabled };
  (isDisabled ? disabledResults : results).push(record);
  const verdict = ratio < floor ? (isDisabled ? "BELOW-DISABLED" : "BELOW") : "ok";
  console.log(`[contrast:admin] ${verdict} ${ratio}:1  ${isDisabled ? "(disabled) " : ""}${box.label}${box.text ? ` «${String(box.text).slice(0, 40)}»` : ""}  fg rgb(${sample.fg.join(",")}) on rgb(${sample.bg.join(",")})`);
  if (ratio < floor) {
    if (isDisabled) disabledFailures += 1;
    else failures += 1;
  }
}

const refusals = noGlyph.length + skipped.length;
const refusalSummary = refusals > 0
  ? `; ${noGlyph.length} box(es) held no glyph and were not measured, ${skipped.length} were too small to hold a reading`
  : "";
// A capture where nothing could be read is not a passing page: it is a capture that measured
// nothing, and reporting it as ok would be the absence-as-a-measurement mistake one level up.
if (results.length === 0 && disabledResults.length === 0) {
  console.error(`[contrast:admin] REFUSED: no box on ${PAGE || "the page"} could be measured (${refusals} refused)${refusalSummary}`);
  process.exit(1);
}

if (JSON_OUT) {
  writeFileSync(
    JSON_OUT,
    JSON.stringify(
      {
        floor: FLOOR,
        note:
          "Measured from a signed-in screenshot with scripts/contrast-admin-check.mjs, which uses the same measurement as contrast-sweep.mjs. The sweep cannot reach these pages until it can carry a session.",
        refusals: { [PAGE || "unknown"]: { noGlyph: noGlyph.length, tooSmall: skipped.length } },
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

const lowestDisabled = disabledResults.length ? Math.min(...disabledResults.map((r) => r.ratio)) : null;
const behindSummary = behindModal > 0 ? `; ${behindModal} elements behind the open dialog were not measured, because the backdrop dims them` : "";
const disabledSummary = disabledResults.length
  ? `${disabledResults.length} disabled controls measured separately, lowest ${lowestDisabled}:1 against a ${DISABLED_AT}:1 floor`
  : "no disabled controls in this capture";

if (JSON_OUT) {
  // The disabled set rides along in the baseline so a later run can show it changed, rather than only
  // the enabled set being on record.
  writeFileSync(
    JSON_OUT,
    JSON.stringify(
      {
        floor: FLOOR,
        disabledFloor: DISABLED_AT,
        note:
          "Measured from a signed-in screenshot with scripts/contrast-admin-check.mjs. Enabled elements must reach `floor`; disabled controls are measured separately against `disabledFloor` because WCAG 1.4.3 exempts inactive components, and the earlier version of this script skipped them entirely.",
        refusals: { [PAGE || "unknown"]: { noGlyph: noGlyph.length, tooSmall: skipped.length } },
        pages: { ...(JSON_OUT.includes("baseline") ? readExisting(JSON_OUT) : {}), [PAGE || "unknown"]: results },
        disabledPages: { [PAGE || "unknown"]: disabledResults },
      },
      null,
      2,
    ) + "\n",
  );
}

if (failures > 0) {
  console.error(`[contrast:admin rules v${MEASUREMENT_RULES_VERSION}] FAILED: ${failures} of ${results.length} enabled elements are below ${FLOOR}:1 (${disabledSummary})`);
  process.exit(1);
}
if (disabledFailures > 0) {
  console.error(
    `[contrast:admin rules v${MEASUREMENT_RULES_VERSION}] FAILED-DISABLED: ${disabledFailures} disabled controls are below the ${DISABLED_AT}:1 floor, lowest ${lowestDisabled}:1. ` +
      "This is not an AA failure: WCAG 1.4.3 exempts inactive components. It means the control no longer reads as a control, which is a discoverability defect.",
  );
  process.exit(1);
}
console.log(`[contrast:admin rules v${MEASUREMENT_RULES_VERSION}] ok: ${results.length} elements on ${PAGE || "the page"} at or above ${FLOOR}:1; ${disabledSummary}${behindSummary}${refusalSummary}`);

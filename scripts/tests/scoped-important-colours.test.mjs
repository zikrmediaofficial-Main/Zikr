import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * A scoped !important colour is a decision, not an accident.
 *
 * `#main-content .kids-hud .text-brand-emerald { color: #1f7a63 !important; }` exists for a
 * real reason — the HUD tiles became white cards and the dark-surface utilities are invisible
 * on white — but it repaints every text-brand-emerald in that subtree from a stylesheet
 * hundreds of lines away. A component author writing the normal utility gets a colour they
 * cannot see the source of, and the contrast-token test passes because it reads token pairs,
 * not scoped overrides. That is how four chips on /en/kids reached 4.29:1 without anyone
 * touching them.
 *
 * So every scoped !important colour override is listed in scripts/scoped-important-colours.json
 * with the block that owns it and a line saying what it repaints and why it is there. The
 * check fails in both directions: a new selector must be acknowledged, and an acknowledged
 * selector that no longer exists must be removed. The list can only shrink.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const BASELINE = JSON.parse(readFileSync(join(root, "scripts/scoped-important-colours.json"), "utf8"));

const CSS_FILES = ["src/app/globals.css", "src/styles/tokens.css"];
const COLOUR = /(^|;)\s*(color|background-color|border-color|fill|stroke|outline-color)\s*:\s*[^;]*!important/m;

const found = new Set();
for (const file of CSS_FILES) {
  const css = readFileSync(join(root, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const [, selectorList, body] = rule;
    if (!COLOUR.test(body)) continue;
    for (const part of selectorList.split(",")) {
      const selector = part.replace(/\s+/g, " ").trim();
      if (!selector) continue;
      const scoped = /^(#|\.)/.test(selector) && /[ >]/.test(selector);
      if (!scoped) continue;
      // The site-wide ink remap is one systematic rule, not a component override.
      if (/^#main-content \[class~=/.test(selector)) continue;
      found.add(selector);
    }
  }
}

const acknowledged = new Set(BASELINE.selectors.map((entry) => entry.selector));
const blocks = BASELINE.blocks ?? {};

const added = [...found].filter((selector) => !acknowledged.has(selector)).sort();
const removed = [...acknowledged].filter((selector) => !found.has(selector)).sort();

assert.deepEqual(
  added,
  [],
  "a scoped !important colour was added without acknowledgement: " +
    added.join(", ") +
    " — add each selector to scripts/scoped-important-colours.json under the block that owns it, " +
    "with a line saying what it repaints and why it cannot be done in the component",
);

assert.deepEqual(
  removed,
  [],
  "these selectors are in scripts/scoped-important-colours.json but no longer override a colour: " +
    removed.join(", ") +
    " — remove them, so the list keeps shrinking",
);

// Every acknowledged selector names a block that carries a written note.
const blocksUsed = new Set(BASELINE.selectors.map((entry) => entry.block));
for (const block of blocksUsed) {
  assert.ok(blocks[block], "the block " + block + " has no note saying what it repaints");
  assert.ok(blocks[block].length > 40, "the note for " + block + " does not say enough to review it");
}

console.log(
  "scoped-important-colours: ok (" +
    found.size +
    " acknowledged overrides in " +
    blocksUsed.size +
    " blocks, no additions, no stale entries)",
);

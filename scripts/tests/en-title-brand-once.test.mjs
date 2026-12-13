import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The brand appears once in a title tag.
 *
 * The root layout's title template is "%s | ZIKR" (src/components/layout/root-document.tsx).
 * Any page whose own title also carries the brand renders it twice — "دليل أقسام ذِكر |
 * ZIKR | ZIKR" was live, and a sweep of thirteen English routes found six more of the same
 * shape: "ZIKR Kids | ZIKR", "ZIKR Kids | Games | ZIKR", "ZIKR Videos & Social Channels |
 * ZIKR", "About ZIKR | ZIKR", "How to use ZIKR | ZIKR".
 *
 * So the rule is: a page names itself, the template names the site. This checks the English
 * title map, which is where a static page's title lives, and the one page whose title comes
 * from a shared message key rather than the map.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const TITLES = readFileSync(join(root, "src/lib/i18n/en-titles.ts"), "utf8");
const VIDEOS = readFileSync(join(root, "src/app/(ar)/videos/page.tsx"), "utf8");

const BRAND = /ZIKR/i;

// 1. No English title in the map carries the brand. Descriptions may: they are prose, and
//    they are not wrapped by the template.
const entries = [...TITLES.matchAll(/^\s*"(\/[^"]*)":\s*\{?([\s\S]*?)(?=^\s*"\/|\n\};?)/gm)];
const offenders = [];
for (const [, path, body] of entries) {
  const titleMatch = body.match(/title:\s*"([^"]*)"/);
  if (!titleMatch) continue;
  if (BRAND.test(titleMatch[1])) offenders.push(path + " → " + titleMatch[1]);
}
assert.deepEqual(
  offenders,
  [],
  "these English titles carry the brand and the layout template appends it again: " +
    offenders.join("; ") +
    " — name the page, let the template name the site",
);

// 2. The videos page's title must not be the heading's own string, which names the brand.
assert.ok(
  !/title:\s*t\(locale,\s*"videos\.page\.zikr-videos-social-channels"\)/.test(VIDEOS),
  "the videos page titles itself with the heading's string, which carries the brand, so the tab reads it twice",
);

console.log("en-title-brand-once: ok (no English title carries the brand the template adds)");

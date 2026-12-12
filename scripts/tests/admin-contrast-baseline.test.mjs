// The contrast sweep measures anonymous pages, so no admin screen has ever been in a list
// it could measure. On 2026-12-11 the admin data-read card reported good news in pale mint
// on pale mint, 1.06:1, and nothing caught it: the sweep cannot sign in, and no admin
// screen was on any list.
//
// This holds the arrangement that replaces "nothing":
//   - the sweep and the admin check measure with the same code (contrast-pixels.mjs), so a
//     number from one means the same as a number from the other;
//   - a checked-in admin baseline records the measured ratio for each admin element, so a
//     regression shows up as a changed number rather than as a screenshot nobody re-reads;
//   - the baseline cannot be recorded below the floor.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");

const sweep = read("scripts/contrast-sweep.mjs");
const adminCheck = read("scripts/contrast-admin-check.mjs");
const pixels = read("scripts/contrast-pixels.mjs");
const baseline = JSON.parse(read("scripts/contrast-admin-baseline.json"));

assert.match(sweep, /from "\.\/contrast-pixels\.mjs"/, "the sweep must measure with the shared code, not its own copy");
assert.match(adminCheck, /from "\.\/contrast-pixels\.mjs"/, "the admin check must measure with the same shared code");
assert.match(pixels, /export const measureBox/, "the shared measurement must expose measureBox");

assert.ok(baseline.floor >= 4.5, "the admin floor must not be lowered below the WCAG AA body-text floor");

// The panel has one theme. Saying "both themes" measures one and passes on the other, so
// the baseline names the theme it measured, and this check fails the moment a second one
// appears anywhere - at which point the baseline has to be re-measured, not assumed.
assert.deepEqual(baseline.themes, ["light"], "the admin baseline must declare the theme it measured");
assert.match(baseline.themeNote ?? "", /one theme/, "the baseline must say why there is one theme");
const globals = read("src/app/globals.css");
assert.match(globals, /color-scheme:\s*light/, "the document is declared light; if that changes, the baseline is stale");
assert.doesNotMatch(globals, /prefers-color-scheme/, "a dark mode rule means the admin now has two themes and needs a second measurement");
const themeAttributeUsers = ["src/app", "src/features/admin", "src/components"]
  .flatMap((dir) => {
    const out = [];
    const walk = (path) => {
      for (const entry of readdirSync(path, { withFileTypes: true })) {
        const child = `${path}/${entry.name}`;
        if (entry.isDirectory()) walk(child);
        else if (/\.(tsx?|css)$/.test(entry.name) && /data-theme/.test(read(child))) out.push(child);
      }
    };
    walk(dir);
    return out;
  });
assert.deepEqual(themeAttributeUsers, [], "a data-theme attribute means a second theme exists and the baseline must be re-measured");
assert.ok(baseline.pages && Object.keys(baseline.pages).length > 0, "the admin baseline must name at least one screen");

const health = baseline.pages["/admin/health"];
assert.ok(Array.isArray(health) && health.length > 0, "the admin baseline must cover /admin/health");
const card = health.filter((entry) => /data-read/.test(entry.label));
assert.ok(card.length >= 2, "the data-read card must record both its value and its sentence");
for (const entry of health) {
  assert.ok(entry.ratio >= baseline.floor, `${entry.label} is recorded at ${entry.ratio}:1, below the ${baseline.floor}:1 floor`);
}

console.log("admin-contrast-baseline: the sweep and the admin check share one measurement, and the data-read card is on the list");

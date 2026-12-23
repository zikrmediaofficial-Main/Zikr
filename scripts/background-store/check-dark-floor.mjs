#!/usr/bin/env node
/**
 * The dark floor, over the whole store, against a recorded baseline.
 *
 * The rule itself lives in check-plate.mjs, but a rule that only runs when somebody remembers to run it
 * is a preference. This runs it over every plate in the store and compares the result with
 * dark-floor-baseline.json, which lists the plates that were already above the floor on the day the rule
 * landed. Two ways to fail:
 *
 *   - a plate that is above the floor and not in the baseline: a new chalky plate slipped in through a
 *     path that never called check-plate;
 *   - a baseline plate that is now at or under the floor, or has gone: the debt shrank and the baseline
 *     was not updated, so the file is lying about how much debt there is.
 *
 * The baseline may only shrink. That is the whole point of recording it rather than allowing a ceiling:
 * a count that can drift upward is not a ratchet.
 *
 * ANY PR THAT ADDS OR REPLACES A PLATE REGENERATES THE BASELINE IN THAT SAME PR. On 21 December #1714 landed
 * two plates above the floor and #1718 landed this ratchet after them with a baseline built from a tree that
 * did not have them, which turned main red on its own test and failed the next three PRs for a reason none of
 * them caused. A ratchet that reads a committed snapshot can break a branch purely by batch order, so the
 * plates and the baseline have to land together.
 *
 * Scoped by family exactly as check-plate.mjs scopes it: clay, painted and paper-cut are governed; kids and
 * shadow are exempt; ink-wash and promo are recorded and not governed.
 *
 * Usage: node scripts/background-store/check-dark-floor.mjs [--json]
 */
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const DARK_FLOOR = 45;
const GOVERNED = ["clay", "painted", "paper"];
const PLATES = "media/background-store/plates";
const BASELINE = "scripts/background-store/dark-floor-baseline.json";

function p5(file) {
  // The same measurement check-plate.mjs makes, or the two disagree at the boundary: 216x384 in rgb24 with
  // Rec.709 weights, not ffmpeg's gray, which uses a different conversion. Measured on the store, the two
  // readings put one plate on opposite sides of the floor - which is exactly the kind of near-miss a bulk
  // check must not introduce.
  const buf = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vf", "scale=216:384,format=rgb24", "-f", "rawvideo", "-"], { maxBuffer: 8 * 1024 * 1024 });
  const values = [];
  for (let i = 0; i < buf.length; i += 3) {
    values.push(Math.round(0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2]));
  }
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length * 0.05)];
}

const familyOf = (name) => GOVERNED.find((f) => name.startsWith(`${f}-`)) ?? null;
const baseline = JSON.parse(readFileSync(BASELINE, "utf8"));
const known = new Set(baseline.plates ?? []);
const measured = new Map();
for (const name of readdirSync(PLATES).filter((n) => n.endsWith(".jpg")).sort()) {
  if (!familyOf(name)) continue;
  measured.set(name, p5(path.join(PLATES, name)));
}
const over = [...measured].filter(([, value]) => value > DARK_FLOOR).map(([name]) => name);
const added = over.filter((name) => !known.has(name));
const cleared = [...known].filter((name) => !over.includes(name));

const report = { floor: DARK_FLOOR, governed: measured.size, over: over.length, baseline: known.size, added, cleared };
if (process.argv.includes("--json")) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`dark floor: ${over.length} of ${measured.size} governed plates above p5 ${DARK_FLOOR}, baseline ${known.size}`);
}
if (added.length) {
  console.error(`REFUSING: ${added.length} plate(s) above the dark floor and not in the baseline - run check-plate.mjs --image <path> --family <family> on each:\n  ${added.join("\n  ")}`);
  process.exit(1);
}
if (cleared.length) {
  console.error(`REFUSING: ${cleared.length} baseline plate(s) are now at or under the floor, so the baseline overstates the debt - remove them from ${BASELINE}:\n  ${cleared.join("\n  ")}`);
  process.exit(1);
}

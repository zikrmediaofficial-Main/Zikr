#!/usr/bin/env node
/**
 * The map's carriageway overlap, held to today's numbers and no worse.
 *
 * `measure-raml-carriageway-overlap.mjs` is the measurement: it prints how many footprints
 * contain a drivable centre-line, how many intersect the swept carriageway, and how deep. On
 * 21 December that was 54 and 161 on the checked-in raml.json - every one of the 54 generated
 * infill, none of them mapped - and the generator that put them there has been fixed so it
 * cannot place another (scripts/build-osm-chunk.mjs).
 *
 * The fix cannot remove the ones already in the shipped map: that needs a regeneration against
 * OSM data, which is a separate change with its own review. So this holds the line in both
 * directions, the way the source-text ratchet does: a count that rises is a regression and
 * fails, and a count that falls without the baseline being updated also fails, because a
 * baseline nobody moves after a fix is how a ratchet quietly stops meaning anything.
 *
 * Usage: node scripts/taxi-carriageway-ratchet.mjs [raml.json]
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const BASELINE = "scripts/taxi-carriageway-baseline.json";
const chunk = process.argv[2] ?? "src/features/kids/components/games/taxi/raml/raml.json";

let report;
try {
  execFileSync("node", ["scripts/measure-raml-carriageway-overlap.mjs", chunk], { encoding: "utf8" });
  // The harness exits non-zero while anything overlaps, so a clean tree lands here only when
  // the count is zero - which is the goal state, not an error.
  report = null;
} catch (error) {
  report = error.stdout ?? "";
}
if (report === null) {
  console.log("taxi-carriageway: no footprint contains a drivable centre-line. Nothing to hold.");
  process.exit(0);
}
let measured;
try {
  measured = JSON.parse(report);
} catch {
  console.error("taxi-carriageway: the harness printed something that is not JSON:\n" + report);
  process.exit(1);
}

const baseline = JSON.parse(readFileSync(BASELINE, "utf8"));
const now = {
  centreLineInside: measured.centreLineInside.total,
  sweptCarriageway: measured.sweptCarriageway.total,
};

if (now.centreLineInside > baseline.centreLineInside || now.sweptCarriageway > baseline.sweptCarriageway) {
  console.error(
    `taxi-carriageway: worse than the baseline. footprints containing a centre-line ${now.centreLineInside} ` +
      `(baseline ${baseline.centreLineInside}), intersecting the swept carriageway ${now.sweptCarriageway} ` +
      `(baseline ${baseline.sweptCarriageway}). The generator must not place a block in a road.`,
  );
  process.exit(1);
}
if (now.centreLineInside < baseline.centreLineInside || now.sweptCarriageway < baseline.sweptCarriageway) {
  console.error(
    `taxi-carriageway: better than the baseline - ${now.centreLineInside} centre-line (baseline ` +
      `${baseline.centreLineInside}), ${now.sweptCarriageway} swept (baseline ${baseline.sweptCarriageway}). ` +
      `Update ${BASELINE} in the same commit that fixed it, so the ratchet holds the new number.`,
  );
  process.exit(1);
}
console.log(
  `taxi-carriageway: ${now.centreLineInside} footprints contain a centre-line, ${now.sweptCarriageway} ` +
    `intersect the swept carriageway - unchanged from the baseline`,
);

#!/usr/bin/env node
/**
 * Coverage per tag over what the library actually holds today.
 *
 * The counts are per tag rather than per section on purpose: an asset that serves four registers
 * counts four times, because that is the reuse it buys. A tag with zero coverage is printed as
 * zero rather than left out.
 */
import { pathToFileURL } from "node:url";

const { SCENE_PLATE_SPECS } = await import(pathToFileURL("src/features/videos/services/scene-plate-specs.ts").href);
const { buildElementSet } = await import(pathToFileURL("src/features/videos/services/scene-element-library.ts").href);
const { serveTagsForOrigin, SCENE_PLACES, SCENE_TIMES, SCENE_MOTIONS, SCENE_TEXT_AREAS } = await import(
  pathToFileURL("src/features/videos/services/scene-serve-tags.ts").href
);

const plates = SCENE_PLATE_SPECS.map((spec) => ({ id: spec.id, tags: serveTagsForOrigin({ mood: spec.mood, originTopic: spec.topic }) }));
const elements = buildElementSet().map((element) => ({ id: element.id, tags: serveTagsForOrigin({ mood: element.mood, originTopic: element.palette }) }));
const all = [...plates, ...elements];

const tally = (values) => {
  const counts = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
};

console.log(`assets: ${all.length} (${plates.length} plates, ${elements.length} elements)`);
console.log("\nregister coverage (an asset counts once per register it serves):");
const registerCounts = tally(all.flatMap((asset) => asset.tags.registers));
for (const [register, count] of Object.entries(registerCounts).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${register.padEnd(9)} ${count}`);
}
console.log("\nmood coverage:");
for (const [mood, count] of Object.entries(tally(all.map((asset) => asset.tags.mood))).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${mood.padEnd(11)} ${count}`);
}
const thin = (label, vocabulary, values) => {
  const counts = tally(values);
  const empty = vocabulary.filter((value) => !counts[value]);
  console.log(`\n${label}: ${Object.keys(counts).length} of ${vocabulary.length} tags carry anything`);
  if (empty.length) console.log(`  empty: ${empty.join(", ")}`);
};
thin("place", SCENE_PLACES, all.map((asset) => asset.tags.place));
thin("time of day", SCENE_TIMES, all.map((asset) => asset.tags.time));
thin("motion", SCENE_MOTIONS, all.map((asset) => asset.tags.motion));
thin("text area", SCENE_TEXT_AREAS, all.map((asset) => asset.tags.textArea));

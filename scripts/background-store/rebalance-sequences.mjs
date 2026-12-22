#!/usr/bin/env node
/**
 * Rebalance every sequence so a film draws from several plates, not one picture with several moves.
 *
 * The owner watched a 19-second film and asked why the ready-made clips always arrive as one scene
 * rather than several. The per-scene ceiling answered a different question: it stops one scene holding
 * the frame for more than five seconds, and it let a six-scene film be one plate the whole way through.
 * The rule is now at the level he was looking at - at least three distinct plates, and no plate over a
 * third of the runtime - and this script makes the declared sequences satisfy it without inventing
 * material: it keeps each sequence's own scenes where they are already distinct, drops the repeats, and
 * tops up from the same family and topic, preferring a plate the sequence has not used yet.
 *
 * Usage:
 *   node scripts/background-store/rebalance-sequences.mjs --table scripts/background-store/scenes-plates.json
 *   node scripts/background-store/rebalance-sequences.mjs --all          # every sequence in the catalogue
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const CATALOGUE = path.join(ROOT, "src/features/videos/data/background-catalogue.json");
const MIN_PLATES = 3;
const MAX_SHARE = 1 / 3;
const CROSSFADE = 1;
const SCENES = 6;

const catalogue = JSON.parse(readFileSync(CATALOGUE, "utf8"));
const byPickerId = new Map(catalogue.clips.filter((c) => c.pickerId).map((c) => [c.pickerId, c]));
/**
 * One plate, one name. The same plate arrives under several spellings: a plate scene is named by its
 * set id (`set-02-town-street`), a clip built from it names the file
 * (`media/clay-sets/set-02-town-street-f8fa3beb.png`), and a plate made for the store is a path under
 * media/background-store/plates. Comparing the strings counts one plate as two and lets a film that is
 * one picture pass as several.
 */
const plateOf = (id) => {
  const clip = byPickerId.get(id);
  const named = clip?.storage?.recipe?.plate ?? clip?.source?.plate ?? id;
  const base = String(named).split("/").pop() ?? String(named);
  return base.replace(/\.[a-z0-9]+$/i, "").replace(/-[0-9a-f]{8}$/i, "");
};
const familyOf = (id) => byPickerId.get(id)?.family ?? null;
const topicOf = (id) => byPickerId.get(id)?.topic ?? null;

const runtime = (seconds) => Math.round((seconds.reduce((a, b) => a + b, 0) - (seconds.length - 1) * CROSSFADE) * 100) / 100;
const largestShare = (ids, seconds) => {
  const total = runtime(seconds) || 1;
  const per = new Map();
  ids.forEach((id, i) => per.set(plateOf(id), (per.get(plateOf(id)) ?? 0) + seconds[i]));
  let largest = 0;
  for (const v of per.values()) largest = Math.max(largest, Math.min(1, v / total));
  return { largest: Math.round(largest * 1000) / 1000, plates: per.size };
};

let changed = 0;
for (const sequence of catalogue.sequences) {
  const ids = sequence.sceneIds ?? sequence.plateIds ?? [];
  if (ids.length === 0) continue;
  const family = sequence.family ?? familyOf(ids[0]) ?? "clay";
  const topic = sequence.topic;
  const keep = [];
  const seen = new Set();
  for (const id of ids) {
    const plate = plateOf(id);
    if (seen.has(plate)) continue;
    seen.add(plate);
    keep.push(id);
  }
  // The pool: same family, same topic first, then the same family anywhere - a film is one world.
  // A film also holds one time of day. Plates from one world in two lights - a night courtyard beside a
  // sunset street - is the same failure one level up from mixing families, and the first mechanical pass
  // here made exactly that film. The pool is filtered by the sequence's own prevailing time of day first.
  const timeOfDayOf = (id) => byPickerId.get(id)?.timeOfDay ?? null;
  const counts = new Map();
  for (const id of ids) {
    const t = timeOfDayOf(id);
    if (t) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  const prevailing = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  // Keep only the scenes in the prevailing light, then top up. A film that keeps a dawn plate beside a
  // dusk plate is two lights in one picture, which is what the time-of-day rule refuses.
  const keptInLight = keep.filter((id) => !prevailing || timeOfDayOf(id) === prevailing);
  keep.length = 0;
  keep.push(...keptInLight);
  const sameTopic = catalogue.clips.filter((c) => c.pickerId && (c.family ?? "clay") === family && c.topic === topic && (!prevailing || c.timeOfDay === prevailing)).map((c) => c.pickerId);
  const sameFamily = catalogue.clips.filter((c) => c.pickerId && (c.family ?? "clay") === family && (!prevailing || c.timeOfDay === prevailing)).map((c) => c.pickerId);
  for (const pool of [sameTopic, sameFamily]) {
    for (const id of pool) {
      if (keep.length >= SCENES) break;
      const plate = plateOf(id);
      if (seen.has(plate)) continue;
      seen.add(plate);
      keep.push(id);
    }
    if (keep.length >= SCENES) break;
  }
  if (keep.length < MIN_PLATES) {
    console.log(`leave  ${sequence.id}: the ${family} family cannot give it ${MIN_PLATES} plates (${keep.length})`);
    continue;
  }
  // Varied scene seconds, the same shape the hand-written sequences had: nothing over the 5s ceiling.
  const seconds = keep.map((_, i) => [4.8, 4.4, 4.6, 4.9, 4.3, 4.7, 4.5][i % 7]);
  // If topping up could not get the share under the ceiling, drop scenes from the plate carrying most
  // of the film until it does. A sequence that cannot satisfy the rule is shorter, not exempt.
  let check = largestShare(keep, seconds);
  let guard = 0;
  while (check.largest > MAX_SHARE + 0.001 && keep.length > MIN_PLATES && guard < 12) {
    guard += 1;
    const per = new Map();
    keep.forEach((id, i) => per.set(plateOf(id), (per.get(plateOf(id)) ?? 0) + seconds[i]));
    const worst = [...per.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const dropAt = keep.map((id) => plateOf(id)).lastIndexOf(worst);
    if (dropAt < 0) break;
    keep.splice(dropAt, 1);
    seconds.splice(dropAt, 1);
    check = largestShare(keep, seconds);
  }
  if (check.largest > MAX_SHARE + 0.001) {
    console.log(`leave  ${sequence.id}: still ${Math.round(check.largest * 100)}% on one plate`);
    continue;
  }
  const before = `${ids.length} scenes, ${largestShare(ids, sequence.sceneSeconds ?? ids.map(() => 4.5)).plates} plates`;
  // Keep the shape the sequence already had: a plate sequence stays a plate sequence.
  if (sequence.plateIds) sequence.plateIds = keep;
  else sequence.sceneIds = keep;
  sequence.sceneSeconds = seconds;
  changed += 1;
  console.log(`fixed  ${sequence.id.padEnd(26)} ${before} -> ${keep.length} scenes, ${check.plates} plates, largest ${Math.round(check.largest * 100)}%, ${runtime(seconds)}s`);
}
writeFileSync(CATALOGUE, JSON.stringify(catalogue, null, 2) + "\n");
console.log(`rebalanced ${changed} sequences; catalogue written`);

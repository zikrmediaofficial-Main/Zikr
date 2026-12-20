#!/usr/bin/env node
/**
 * Build sequences for every family from the clips the catalogue has already measured.
 *
 * The picker chooses a *sequence*, not a plate, so a family with plates but no sequences is unreachable -
 * which is how five families sat behind a store that served only clay. This script derives the sequences
 * from the catalogue rather than from a hand-written list: every family and topic with at least two
 * admitted plates gets sequences of up to four plates, so a scene that renders later is sequenced without
 * an edit here.
 *
 * Usage: node scripts/background-store/sequences-families.mjs [--check]
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const CATALOGUE = path.join(ROOT, "src/features/videos/data/background-catalogue.json");
const FLOOR = 50; // percent, matching the picker's 0.5 floor
const MAX_PLATES = 4;

const catalogue = JSON.parse(readFileSync(CATALOGUE, "utf8"));
// The admission gate is the emitted store, not a second copy of the rule. This file used to re-derive
// admission from the catalogue with its own copy of the motion floor, so it could name a plate the store
// had refused and the store then dropped the whole sequence for naming an unadmitted plate - a sequence
// built from a rule the picker does not apply. One gate: emit-picker-store decides what a plate is, and
// this reads that list.
const STORE = path.join(ROOT, "src/features/videos/data/background-store.json");
// The store this reads must be the store the CURRENT catalogue describes, not the one from the previous
// emit: a plate added since then is missing from the store, so the family it belongs to is built without
// it and the new plate only joins on the run after - every plate took two passes to count. Emit first, then
// read. The caller's own emit afterwards is what publishes the sequences this file generates.
execFileSync(process.execPath, [path.join(ROOT, "scripts/background-store/emit-picker-store.mjs")], {
  cwd: ROOT,
  stdio: "ignore",
});
const store = JSON.parse(readFileSync(STORE, "utf8"));
const admitted = (store.plates ?? []).map((plate) => ({
  id: plate.id,
  family: plate.family,
  topic: plate.topic,
  register: plate.register ?? null,
  storage: { repo: { path: plate.path } },
}));

const groups = new Map();
for (const clip of admitted) {
  const family = clip.family ?? "clay";
  const key = `${family}\u0000${clip.topic}\u0000${clip.register ?? ""}`;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push({ id: clip.id, plate: clip.storage?.repo?.path ?? clip.id });
}

const generated = [];
for (const [key, ids] of [...groups.entries()].sort()) {
  const [family, topic] = key.split("\u0000");
  // One scene per PLATE, not per move: a sequence of "room push, room sway" is the same picture twice, and
  // the crossfade shows it. Keep the first scene of each plate.
  const seen = new Set();
  const unique = [];
  for (const entry of [...ids].sort((a, b) => a.id.localeCompare(b.id))) {
    if (seen.has(entry.plate)) continue;
    seen.add(entry.plate);
    unique.push(entry.id);
  }
  if (unique.length < 2) continue;
  for (let i = 0, n = 1; i < unique.length; i += MAX_PLATES, n += 1) {
    const plateIds = unique.slice(i, i + MAX_PLATES);
    if (plateIds.length < 2) continue;
    generated.push({ id: `fam-${family}-${topic}-${n}`, topic, family, plateIds });
  }
}

const kept = (catalogue.sequences ?? []).filter((s) => !String(s.id).startsWith("fam-"));
catalogue.sequences = [...kept, ...generated];
writeFileSync(CATALOGUE, `${JSON.stringify(catalogue, null, 2)}\n`);

const byFamily = generated.reduce((acc, s) => ({ ...acc, [s.family]: (acc[s.family] ?? 0) + 1 }), {});
console.log(`sequences: ${generated.length} generated over ${Object.keys(byFamily).length} families, ${kept.length} kept by hand`);
for (const [family, n] of Object.entries(byFamily).sort()) console.log(`  ${family}: ${n}`);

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
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const CATALOGUE = path.join(ROOT, "src/features/videos/data/background-catalogue.json");
const FLOOR = 50; // percent, matching the picker's 0.5 floor
const MAX_PLATES = 4;

const catalogue = JSON.parse(readFileSync(CATALOGUE, "utf8"));
const admitted = (catalogue.clips ?? []).filter(
  (c) => c.pickerId && (c.family ?? (c.category === "clay" ? "clay" : null)) && (c.motion?.changingPairs ?? 0) >= FLOOR,
);

const groups = new Map();
for (const clip of admitted) {
  const family = clip.family ?? "clay";
  const key = `${family}\u0000${clip.topic}`;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(clip.pickerId);
}

const generated = [];
for (const [key, ids] of [...groups.entries()].sort()) {
  const [family, topic] = key.split("\u0000");
  const unique = [...new Set(ids)].sort();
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

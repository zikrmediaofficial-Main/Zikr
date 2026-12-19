#!/usr/bin/env node
/**
 * The quran sequences: which scenes follow which, and for how long each holds the frame.
 *
 * A sequence is the unit a film asks for. One scene cannot carry a 25-second film without stopping
 * moving, so a sequence is six or seven scenes crossfading, and every scene's on-screen time is written
 * down here rather than left to the renderer's default. The ceiling is five seconds, which is the
 * number the store enforces and the number the proof measures.
 *
 * Three sequences rather than one, because two films of the same topic should not open on the same
 * picture: the picker hashes the request id to choose between them.
 *
 * Usage: node scripts/background-store/sequences-quran.mjs [--write]
 *   --write  merge the sequences into the catalogue (default: print what would be written)
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const CATALOGUE = path.join(ROOT, "src/features/videos/data/background-catalogue.json");
const write = process.argv.includes("--write");

/**
 * Scene seconds are varied on purpose: a sequence that changes picture every 4.2s and one that changes
 * every 4.9s do not feel the same, and the film's own pacing is part of what the store provides.
 */
const SEQUENCES = [
  {
    id: "quran-night-passage",
    topic: "quran",
    sceneIds: [
      "quran-night-sea-push",
      "quran-night-camp-push",
      "quran-town-street-pan",
      "quran-night-sea-sway",
      "quran-night-camp-sway",
      "quran-rock-interior-pan",
      "quran-town-gate-pull",
    ],
    sceneSeconds: [4.8, 4.4, 4.6, 4.9, 4.3, 4.7, 4.5],
  },
  {
    id: "quran-dawn-coast",
    topic: "quran",
    sceneIds: [
      "quran-shore-pull",
      "quran-shore-pan",
      "quran-well-palms-pan",
      "quran-desert-push",
      "quran-well-palms-pull",
      "quran-desert-sway",
    ],
    sceneSeconds: [4.9, 4.3, 4.6, 4.4, 4.8, 4.2],
  },
  {
    // The one sequence that draws from both shelves: three clay plates the renderer drifts and three
    // clips that move by themselves. A film made from it proves both paths of the renderer in one picture.
    id: "quran-clay-and-clip",
    topic: "quran",
    sceneIds: [
      "set-09-night-camp",
      "quran-night-sea-push",
      "set-04-shore",
      "quran-shore-pan",
      "quran-rock-interior-pan",
      "set-01-night-sea",
    ],
    sceneSeconds: [4.6, 4.4, 4.8, 4.3, 4.7, 4.5],
  },
  {
    id: "quran-quiet-places",
    topic: "quran",
    sceneIds: [
      "quran-interior-push",
      "quran-rock-interior-pan",
      "quran-well-palms-pull",
      "quran-trench-sway",
      "quran-town-gate-pull",
      "quran-desert-sway",
    ],
    sceneSeconds: [4.5, 4.8, 4.3, 4.7, 4.4, 4.6],
  },
];

const catalogue = JSON.parse(readFileSync(CATALOGUE, "utf8"));
const admitted = new Set(catalogue.clips.filter((c) => c.pickerId).map((c) => c.pickerId));
for (const sequence of SEQUENCES) {
  const missing = sequence.sceneIds.filter((id) => !admitted.has(id));
  if (missing.length) throw new Error(`${sequence.id} names scenes that are not in the catalogue: ${missing.join(", ")}`);
  const over = sequence.sceneSeconds.filter((s) => s > 5);
  if (over.length) throw new Error(`${sequence.id} has a scene over the five-second ceiling: ${over.join(", ")}`);
  if (sequence.sceneIds.length !== sequence.sceneSeconds.length) throw new Error(`${sequence.id}: ids and seconds differ in length`);
  const total = sequence.sceneSeconds.reduce((a, b) => a + b, 0) - (sequence.sceneIds.length - 1);
  console.log(`${sequence.id}: ${sequence.sceneIds.length} scenes, ${total.toFixed(1)}s, longest scene ${Math.max(...sequence.sceneSeconds)}s`);
}

if (write) {
  catalogue.sequences = [
    ...catalogue.sequences.filter((s) => !SEQUENCES.some((n) => n.id === s.id)),
    ...SEQUENCES.map((s) => ({ id: s.id, topic: s.topic, sceneIds: s.sceneIds, sceneSeconds: s.sceneSeconds })),
  ];
  writeFileSync(CATALOGUE, JSON.stringify(catalogue, null, 2) + "\n");
  console.log(`catalogue: ${catalogue.sequences.length} sequences written`);
} else {
  console.log("(dry run: pass --write to merge into the catalogue)");
}

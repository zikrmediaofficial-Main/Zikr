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

/**
 * The adhkar shelf: four sequences of six scenes, drawn from the night and warm plates. A gentler move
 * set than quran's, because adhkar is what a person plays while reciting, not while watching.
 */
const ADHKAR = [
  {
    id: "adhkar-evening-town",
    topic: "adhkar",
    sceneIds: ["adhkar-gate-dusk", "adhkar-street-lamps", "adhkar-room-lamp", "adhkar-gate-sway", "adhkar-street-push", "adhkar-room-sway"],
    sceneSeconds: [4.8, 4.4, 4.6, 4.5, 4.7, 4.3],
  },
  {
    id: "adhkar-warm-room",
    topic: "adhkar",
    sceneIds: ["adhkar-room-lamp", "adhkar-room-sway", "adhkar-camp-fire", "adhkar-well-sway", "adhkar-camp-sway", "adhkar-street-lamps"],
    sceneSeconds: [4.7, 4.3, 4.9, 4.4, 4.6, 4.5],
  },
  {
    id: "adhkar-night-water",
    topic: "adhkar",
    sceneIds: ["adhkar-sea-night", "adhkar-camp-sway", "adhkar-well-sway", "adhkar-camp-fire", "adhkar-sea-night", "adhkar-trench-dusk"],
    sceneSeconds: [4.9, 4.5, 4.3, 4.6, 4.4, 4.8],
  },
  {
    id: "adhkar-morning-water",
    topic: "adhkar",
    sceneIds: ["adhkar-well-morning", "adhkar-well-sway", "adhkar-gate-dusk", "adhkar-room-sway", "adhkar-street-push", "adhkar-trench-dusk"],
    sceneSeconds: [4.6, 4.8, 4.4, 4.7, 4.3, 4.5],
  },
];

/**
 * The light family: abstract light plates for the short contemplative pieces. Same store, different
 * world - a film draws from one family and never from both.
 */
const LIGHT = [
  {
    id: "light-quiet-night",
    topic: "quran",
    family: "light",
    sceneIds: ["scene-001-night-deep-drift-slow", "scene-028-day-cyan-drift-wide", "scene-055-emerald-night-sheen-horizontal", "scene-170-emerald-night-pool-low", "scene-001-night-deep-drift-slow", "scene-055-emerald-night-sheen-horizontal"],
    sceneSeconds: [4.6, 4.4, 4.8, 4.5, 4.3, 4.7],
  },
  {
    id: "light-warm-dawn",
    topic: "quran",
    family: "light",
    sceneIds: ["scene-091-dawn-rose-high-noon", "scene-135-desert-sand-sweep-wide", "scene-028-day-cyan-drift-wide", "scene-091-dawn-rose-high-noon", "scene-135-desert-sand-sweep-wide", "scene-170-emerald-night-pool-low"],
    sceneSeconds: [4.5, 4.7, 4.3, 4.6, 4.4, 4.8],
  },
];

/**
 * The plate sequences: one per new family-topic pair, so the plates wired from batch 1 are not
 * catalogue rows nothing can draw. A sequence draws from one family only; that is the rule the store
 * enforces, and it is why the paper-cut adhkar sequence can borrow the paper-cut quran gate while the
 * painted sequence cannot borrow anything at all yet - it has two scenes and no relatives.
 */
const PLATES = [
  {
    id: "adhkar-paper-lane",
    topic: "adhkar",
    family: "paper-cut",
    sceneIds: ["adhkar-lane-paper-sway", "quran-gate-dusk-pull", "adhkar-lane-paper-push", "quran-gate-dusk-sway", "adhkar-lane-paper-sway", "quran-gate-dusk-pull"],
    sceneSeconds: [4.8, 4.4, 4.6, 4.9, 4.3, 4.5],
  },
  {
    id: "story-courtyard-night",
    topic: "story",
    family: "clay",
    sceneIds: ["story-courtyard-night-push", "story-courtyard-night-pan", "hadith-trench-night-sway", "adhkar-room-niche-push", "hadith-trench-night-pan", "adhkar-room-niche-sway"],
    sceneSeconds: [4.7, 4.3, 4.6, 4.4, 4.8, 4.5],
  },
  {
    // Six plates, six moves, one night. Built to answer the owner's question directly: a film that is
    // several pictures rather than one picture with several moves. Every plate is one he has seen.
    id: "story-night-six-plates",
    topic: "story",
    family: "clay",
    sceneIds: [
      "story-courtyard-night-pan",
      "hadith-trench-night-pan",
      "adhkar-room-niche-sway",
      "quran-night-sea-push",
      "quran-rock-interior-pan",
      "quran-night-camp-sway",
    ],
    sceneSeconds: [4.8, 4.4, 4.6, 4.9, 4.3, 4.7],
  },
  {
    // The kids family, daylit: four plates, four moves, four places a child names. Four is the floor, so
    // this film is four scenes and its largest plate carries about a third of it.
    id: "kids-day-places",
    topic: "kids",
    family: "kids",
    sceneIds: ["kids-classroom-day-push", "kids-garden-day-pan", "kids-playground-day-sway", "kids-shore-morning-pan"],
    sceneSeconds: [4.8, 4.4, 4.6, 4.9],
  },
  {
    id: "general-painted-courtyard",
    topic: "general",
    family: "painted",
    sceneIds: ["general-courtyard-painted-push", "general-room-painted-sway", "general-courtyard-painted-sway", "general-room-painted-push", "general-courtyard-painted-push", "general-room-painted-sway"],
    sceneSeconds: [4.9, 4.3, 4.6, 4.4, 4.7, 4.5],
  },
];

const catalogue = JSON.parse(readFileSync(CATALOGUE, "utf8"));
const admitted = new Set(catalogue.clips.filter((c) => c.pickerId).map((c) => c.pickerId));
for (const sequence of [...SEQUENCES, ...ADHKAR, ...LIGHT, ...PLATES]) {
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
    ...catalogue.sequences.filter((s) => ![...SEQUENCES, ...ADHKAR, ...LIGHT, ...PLATES].some((n) => n.id === s.id)),
    ...[...SEQUENCES, ...ADHKAR].map((s) => ({ id: s.id, topic: s.topic, family: "clay", sceneIds: s.sceneIds, sceneSeconds: s.sceneSeconds })),
    ...LIGHT.map((s) => ({ id: s.id, topic: s.topic, family: "light", sceneIds: s.sceneIds, sceneSeconds: s.sceneSeconds })),
    ...PLATES.map((s) => ({ id: s.id, topic: s.topic, family: s.family, sceneIds: s.sceneIds, sceneSeconds: s.sceneSeconds })),
  ];
  writeFileSync(CATALOGUE, JSON.stringify(catalogue, null, 2) + "\n");
  console.log(`catalogue: ${catalogue.sequences.length} sequences written`);
} else {
  console.log("(dry run: pass --write to merge into the catalogue)");
}

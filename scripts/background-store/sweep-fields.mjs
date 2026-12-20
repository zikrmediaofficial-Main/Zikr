#!/usr/bin/env node
/**
 * Check every field of every entry against the values the store says it uses.
 *
 * The defect this exists for: a clay plate carried `timeOfDay: "still"` - a mood value in a time field -
 * so a query for a day interior could never match it, and the store looked thin from the inside while the
 * plate sat right there. One bad enum does not fail loudly; it just makes an entry unreachable. The first
 * sweep found two of those and 43 procedural scenes carrying moods the vocabulary never declared.
 *
 * It walks the catalogue, pool and excluded both, and fails the build on anything outside the declared
 * values, anything required and missing, and any duplicate id. It is Node rather than a shell tool on
 * purpose: prebuild must not depend on an interpreter the runner happens to have.
 *
 * Usage: node scripts/background-store/sweep-fields.mjs [--manifest PATH] [--json]
 */
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const argOf = (name, fallback) => {
  const at = args.indexOf(name);
  return at >= 0 && args[at + 1] ? args[at + 1] : fallback;
};
const MANIFEST = argOf("--manifest", "src/features/videos/data/background-catalogue.json");
const asJson = args.includes("--json");

// The vocabulary is the store's own, not an imported list. A value belongs here when it names something the
// store actually draws and nothing reads it as an enum; it does not belong here when it is a typo or a value
// borrowed from another field (the `timeOfDay: "still"` this file exists for).
//
// 20 Dec: the drawn families added three values the CC0-stock vocabulary never needed - `place` and `object`
// as subjects, `morning` as a time. They are declared rather than remapped for two reasons. Nothing in the
// renderer, the picker or the worker reads clip.subject or clip.timeOfDay - they are descriptive metadata, so
// no query breaks - and a courtyard really is a place and a shelf of beads really is an object; rewriting 178
// rows to call them `landscape` and `interior` would make the catalogue say something untrue to fit a list
// written before the store drew anything. `morning` is declared for the same reason: the register treats the
// morning light as its own reading, distinct from dawn, and the plates are drawn to it.
const SUBJECT = new Set(["desert", "water", "sky", "mountain", "mosque", "city", "interior", "forest",
  "cave", "ruins", "street", "field", "abstract", "landscape", "place", "object"]);
const MOOD = new Set(["still", "awe", "warmth", "night", "dawn", "storm", "calm", "reflective", "solemn", "hope"]);
const TIME = new Set(["dawn", "day", "dusk", "night", "morning"]);
const BAND = new Set(["low", "medium", "high", "n/a"]);
const CATEGORY = new Set(["coverr-real", "procedural", "clay", "cc0-abstract", "cc0-still-parallax"]);
const DEST = new Set(["film", "public"]);
const REQUIRED = ["id", "kind", "category", "subject", "mood", "timeOfDay", "destinations", "licence"];

const store = JSON.parse(readFileSync(MANIFEST, "utf8"));
const problems = [];
const seen = new Map();
const counts = { pool: 0, excluded: 0 };

function check(clip, where) {
  const id = clip.id ?? "<no id>";
  const bad = (field, value, allowed) =>
    problems.push({ id, where, field, value: value ?? null, allowed: [...allowed] });

  for (const field of REQUIRED) {
    if (!clip[field]) problems.push({ id, where, field, value: null, allowed: ["<required>"] });
  }
  if (!SUBJECT.has(clip.subject)) bad("subject", clip.subject, SUBJECT);
  if (!MOOD.has(clip.mood)) bad("mood", clip.mood, MOOD);
  if (!TIME.has(clip.timeOfDay)) bad("timeOfDay", clip.timeOfDay, TIME);
  if (!BAND.has(clip.motionBand)) bad("motionBand", clip.motionBand, BAND);
  if (!CATEGORY.has(clip.category)) bad("category", clip.category, CATEGORY);
  const destinations = clip.destinations ?? [];
  if (!destinations.length || !destinations.every((d) => DEST.has(d))) bad("destinations", destinations, DEST);

  const pct = clip?.motion?.changingPairs;
  if (pct !== undefined && (typeof pct !== "number" || pct < 0 || pct > 100)) {
    problems.push({ id, where, field: "motion.changingPairs", value: pct, allowed: ["0..100"] });
  }
  if (seen.has(id)) problems.push({ id, where, field: "id", value: "duplicate", allowed: ["unique"] });
  seen.set(id, where);
}

for (const clip of store.clips ?? []) {
  counts.pool += 1;
  check(clip, "pool");
}
for (const clip of store.excluded ?? []) {
  counts.excluded += 1;
  check(clip, "excluded");
}

if (asJson) {
  console.log(JSON.stringify({ counts, problems }, null, 2));
} else {
  console.log(`checked ${counts.pool} in the pool and ${counts.excluded} excluded`);
  if (!problems.length) console.log("no field outside its vocabulary");
  for (const p of problems) {
    console.log(`  ${p.where.padEnd(8)} ${String(p.id).slice(0, 44).padEnd(44)} ${p.field.padEnd(22)} ${JSON.stringify(p.value)} allowed=${JSON.stringify(p.allowed)}`);
  }
}
process.exit(problems.length ? 1 : 0);

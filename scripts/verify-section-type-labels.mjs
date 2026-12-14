#!/usr/bin/env node
// Every section_type that appears in the corpus must have a label in BOTH languages.
//
// This check reads the section_type values from the corpus data, not from a list written
// here. A hard-coded list would prove that the map matches the list; it would say nothing
// about whether it matches the corpus, which is the thing that grows.
//
// It fails, it does not warn. A missing English label used to fall back to the raw value,
// so an English reader saw a chip reading "biography" and nobody noticed. A warning on a
// corpus built by generation is a warning nobody reads.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const LABELS = JSON.parse(
  readFileSync(join(ROOT, "src/features/prophets/section-type-labels.json"), "utf8"),
);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, out);
    else if (name.endsWith(".json")) out.push(p);
  }
  return out;
}

const seen = new Map();
for (const file of walk(join(ROOT, "content/narrative-corpus"))) {
  let data;
  try {
    data = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    continue;
  }
  for (const station of data.stations ?? []) {
    const type = station.section_type;
    if (!type) continue;
    if (!seen.has(type)) seen.set(type, file.replace(ROOT + "/", ""));
  }
}

const missingAr = [];
const missingEn = [];
for (const [type, file] of seen) {
  if (!LABELS.ar[type]) missingAr.push(`${type} (${file})`);
  if (!LABELS.en[type]) missingEn.push(`${type} (${file})`);
}

if (missingAr.length || missingEn.length) {
  console.error("section-type labels are incomplete.");
  if (missingAr.length) console.error("  no Arabic label:", missingAr.join(", "));
  if (missingEn.length) console.error("  no English label:", missingEn.join(", "));
  console.error(
    "Add the label to src/features/prophets/section-type-labels.json. Do not fall back to the raw type.",
  );
  process.exit(1);
}

console.log(
  `section-type labels: ${seen.size} types in the corpus, all labelled in both languages`,
);

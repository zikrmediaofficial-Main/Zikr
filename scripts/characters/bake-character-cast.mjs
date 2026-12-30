#!/usr/bin/env node
/**
 * Write the cast the public characters page renders, from the data that owns it.
 *
 * The page must not carry a written-down copy of a fact the repository already holds. Two facts
 * were written down in the first cut of this page and both would drift the first time the art
 * moved: which state blocks a character has, and which characters exist at all. So:
 *
 *   content/studio/cast-catalogue.json     what a person knows and a directory cannot - the two
 *                                          names, the series, a one-line note.
 *   content/studio/character-blocks.json   which file fills which block, where the convention name
 *                                          is wrong or the block is deliberately absent.
 *   public/video/shows/characters/<slug>/  what is actually on disk.
 *
 * This reads all three and writes src/features/videos/data/character-cast.generated.ts. A block
 * that lands on disk changes the page at the next generation; a character whose directory appears
 * without a catalogue entry fails the run instead of quietly going missing, and a catalogue entry
 * with no art fails it too - a name with no picture is a promise the page cannot keep.
 *
 * Block order is the card order in scripts/characters/cutcastcards.py: turnaround, poses,
 * expressions, speech_shapes, blink, head_turn.
 *
 *   node scripts/characters/bake-character-cast.mjs            # write
 *   node scripts/characters/bake-character-cast.mjs --check    # exit 1 when the committed file differs
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const CATALOGUE = "content/studio/cast-catalogue.json";
const BLOCKS = "content/studio/character-blocks.json";
const ART_ROOT = "public/video/shows/characters";
const OUT = "src/features/videos/data/character-cast.generated.ts";

const STATE_ORDER = ["turnaround", "expressions", "poses", "mouths", "blinkTurn"];

const SHEET_KINDS = [
  ["turnaround", ["turnaround"]],
  ["poses", ["poses"]],
  ["expressions", ["expressions"]],
  ["speech_shapes", ["mouths"]],
  ["blink", ["blink-turn", "blink"]],
  ["head_turn", ["blink-turn"]],
];

const catalogue = JSON.parse(readFileSync(join(ROOT, CATALOGUE), "utf8"));
const manifest = existsSync(join(ROOT, BLOCKS))
  ? JSON.parse(readFileSync(join(ROOT, BLOCKS), "utf8")).characters ?? {}
  : {};

const problems = [];

/** One block, resolved the way the readiness table resolves it. */
function resolveBlock(entry, kind, suffixes, folder, slug) {
  const block = (entry.blocks ?? {})[kind] ?? {};
  if (block.state === "not_applicable") return { state: "not_applicable" };
  const listed = block.files ?? (block.file ? [block.file] : []);
  if (listed.length > 0) {
    const present = listed.filter((rel) => existsSync(join(ROOT, rel)));
    return present.length === listed.length ? { state: "present" } : { state: "missing" };
  }
  const found = suffixes.some((suffix) => existsSync(join(ROOT, folder, `${slug}-${suffix}.png`)));
  return { state: found ? "present" : "missing" };
}

const directories = readdirSync(join(ROOT, ART_ROOT), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

const listed = catalogue.characters.map((character) => character.slug);
for (const slug of directories) {
  if (!listed.includes(slug)) {
    problems.push(
      `${ART_ROOT}/${slug} has art and no entry in ${CATALOGUE}: add its names, its series and its note, or the page cannot show it`,
    );
  }
}

const notDrawn = [];
const characters = catalogue.characters
  .map((character) => {
  const entry = manifest[character.slug] ?? {};
  const folder = entry.dir ?? `${ART_ROOT}/${character.slug}`;
  // A catalogue entry with no directory is a character somebody has cast and nobody has drawn yet.
  // That is not an error and not a card: it is named in the catalogue so the cast is written down in
  // one place, and it appears on the page the moment its art lands. A directory that exists but has
  // no card IS an error - the art is there and the page would silently omit it.
  if (!existsSync(join(ROOT, folder))) {
    notDrawn.push(`${character.slug} (${character.nameAr})`);
    return null;
  }
  // The page counts five blocks; the readiness table counts six. blink and head_turn are one row on
  // the page because one combined sheet fills both, so they merge into blinkTurn: present if either
  // is, deliberately absent only when both are.
  const byBlock = {};
  for (const [kind, suffixes] of SHEET_KINDS) {
    byBlock[kind] = resolveBlock(entry, kind, suffixes, folder, character.slug).state;
  }
  const states = [];
  const notApplicable = [];
  for (const kind of ["turnaround", "poses", "expressions"]) {
    if (byBlock[kind] === "present") states.push(kind);
  }
  if (byBlock.speech_shapes === "present") states.push("mouths");
  const blinkPair = [byBlock.blink, byBlock.head_turn];
  if (blinkPair.includes("present")) states.push("blinkTurn");
  // Ordered the way the page renders the strip, so the generated file reads like the page.
  states.sort((a, b) => STATE_ORDER.indexOf(a) - STATE_ORDER.indexOf(b));
  if (!blinkPair.includes("present") && blinkPair.every((state) => state === "not_applicable")) {
    notApplicable.push("blinkTurn");
  }
  if (byBlock.speech_shapes === "not_applicable") notApplicable.push("mouths");
  const card = `/video/shows/characters/${character.slug}/${character.slug}-card.webp`;
  if (!existsSync(join(ROOT, "public", card))) {
    problems.push(`${character.slug}: the directory exists and ${card} does not; run python3 scripts/characters/cutcastcards.py`);
    return null;
  }
  const seriesIds = catalogue.series.map((series) => series.id);
  if (!seriesIds.includes(character.series)) {
    problems.push(`${character.slug}: series "${character.series}" is not in the catalogue's series list`);
  }
  return { ...character, card, states, notApplicable };
  })
  .filter(Boolean);

if (notDrawn.length > 0) {
  console.log(`[character-cast] cast and not drawn yet, so no card: ${notDrawn.join(", ")}`);
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`[character-cast] ${problem}`);
  process.exit(1);
}

const quote = (value) => JSON.stringify(value);
const lines = [
  "// Generated by scripts/characters/bake-character-cast.mjs. Do not edit by hand.",
  "// Run `node scripts/characters/bake-character-cast.mjs` after a character, a block or a series changes.",
  "",
  "import type { CastCharacter, CastSeries } from \"./character-cast\";",
  "",
  "export const GENERATED_SERIES: readonly CastSeries[] = [",
  ...catalogue.series.map(
    (series) =>
      "  {\n" +
      `    id: ${quote(series.id)},\n` +
      `    nameAr: ${quote(series.nameAr)},\n` +
      `    nameEn: ${quote(series.nameEn)},\n` +
      `    kindAr: ${quote(series.kindAr)},\n` +
      `    kindEn: ${quote(series.kindEn)},\n` +
      `    descriptionAr: ${quote(series.descriptionAr)},\n` +
      `    descriptionEn: ${quote(series.descriptionEn)},\n` +
      (series.href ? `    href: ${quote(series.href)},\n` : "") +
      "  },",
  ),
  "];",
  "",
  "export const GENERATED_CHARACTERS: readonly CastCharacter[] = [",
  ...characters.map((character) =>
    [
      "  {",
      `    slug: ${quote(character.slug)},`,
      `    nameAr: ${quote(character.nameAr)},`,
      `    nameEn: ${quote(character.nameEn)},`,
      `    seriesId: ${quote(character.series)},`,
      `    card: ${quote(character.card)},`,
      `    states: [${character.states.map(quote).join(", ")}],`,
      character.notApplicable.length ? `    notApplicable: [${character.notApplicable.map(quote).join(", ")}],` : null,
      character.noteAr ? `    noteAr: ${quote(character.noteAr)},` : null,
      character.noteEn ? `    noteEn: ${quote(character.noteEn)},` : null,
      "  },",
    ]
      .filter(Boolean)
      .join("\n"),
  ),
  "];",
  "",
];

const body = lines.join("\n");
if (process.argv.includes("--check")) {
  const existing = existsSync(join(ROOT, OUT)) ? readFileSync(join(ROOT, OUT), "utf8") : "";
  if (existing !== body) {
    console.error(`[character-cast] ${OUT} is out of date; run node scripts/characters/bake-character-cast.mjs`);
    process.exit(1);
  }
  console.log(`[character-cast] ${OUT} is current (${characters.length} characters)`);
} else {
  writeFileSync(join(ROOT, OUT), body);
  console.log(`[character-cast] wrote ${OUT}: ${characters.length} characters, ${catalogue.series.length} series`);
}

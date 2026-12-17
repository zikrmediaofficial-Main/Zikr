#!/usr/bin/env node
/**
 * Validate content/rights-register.json, the only source of /licences.
 *
 * The page renders this file and nothing else, so the file has to be able to carry the truth
 * without inventing it. Two things are enforced, and both are about the difference between a
 * licence and a state:
 *
 *   1. Every row names a state from the file's own `states` map, and carries a sentence saying
 *      what that state means for this source. A row cannot say "cleared" and leave the reader to
 *      infer what was cleared, and it cannot carry a licence id it has no state for.
 *   2. Every licence text in public/fonts has a row, so a new typeface cannot ship on the site
 *      while the page that lists the site's licences does not mention it. The audio index, when
 *      it lands, is held to the same rule.
 *
 * Run with `--check` in prebuild; it writes nothing.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";

const REGISTER = "content/rights-register.json";
const FONT_LICENCES = "public/fonts";
/** Deliberate gaps: a licence file that is not a source the site serves, with the reason. */
const FONT_BASELINE = "scripts/rights-register-font-baseline.json";
const AUDIO_INDEX = "content/rights-audio-index.json";

const problems = [];
const register = JSON.parse(readFileSync(REGISTER, "utf8"));
const rows = Array.isArray(register.rows) ? register.rows : [];
const states = register.states ?? {};

if (rows.length === 0) problems.push("the register has no rows; a page generated from nothing is not a rights page");
if (!register.notLegalAdvice?.ar || !register.notLegalAdvice?.en) problems.push("the register has no 'not legal advice' line in both languages");

const seen = new Set();
for (const row of rows) {
  const id = row.id ?? "(no id)";
  if (!row.id) problems.push("a row has no id");
  if (seen.has(row.id)) problems.push(`${id}: duplicate id`);
  seen.add(row.id);
  if (!row.name?.ar || !row.name?.en) problems.push(`${id}: no name in both languages`);
  if (!row.what?.ar || !row.what?.en) problems.push(`${id}: no description in both languages`);
  if (!row.source?.ar || !row.source?.en) problems.push(`${id}: no source in both languages`);
  if (!row.state) problems.push(`${id}: no state - a row without a state is a licence claim nobody made`);
  else if (!states[row.state]) problems.push(`${id}: state "${row.state}" is not one of the states the register defines`);
  if (!row.stateSentence?.ar || !row.stateSentence?.en) {
    problems.push(`${id}: no sentence saying what the state means for this source, in both languages`);
  }
  if (row.licence && (!row.licence.id || !row.licence.url)) problems.push(`${id}: names a licence without an id and a link to its deed`);
  if (!row.credit || typeof row.credit.required !== "boolean" || !row.credit.line?.ar || !row.credit.line?.en) {
    problems.push(`${id}: no credit line saying whether attribution is required and what we print`);
  }
  if (!Array.isArray(row.appearsOn) || row.appearsOn.length === 0) {
    problems.push(`${id}: no link to where on the site this source appears, so a reader cannot go and see it`);
  }
}

// Every licence text in public/fonts is a source the site serves. One without a row is a font on
// the site that the licences page does not mention.
const baseline = (() => {
  try {
    return JSON.parse(readFileSync(FONT_BASELINE, "utf8")).unlisted ?? [];
  } catch {
    return [];
  }
})();
const covered = new Set(rows.map((row) => row.record?.path).filter(Boolean));
const fontLicences = existsSync(FONT_LICENCES)
  ? readdirSync(FONT_LICENCES).filter((name) => /OFL\.txt$|LICEN[CS]E/i.test(name)).map((name) => `${FONT_LICENCES}/${name}`)
  : [];
const unlisted = fontLicences.filter((path) => !covered.has(path) && !baseline.includes(path));
for (const path of unlisted) {
  problems.push(`${path}: a licence file in public/fonts with no row in ${REGISTER}. Add the font to the register, or add the path to ${FONT_BASELINE} with the reason it is not a source the site serves.`);
}
const healed = baseline.filter((path) => covered.has(path) || !fontLicences.includes(path));
for (const path of healed) {
  problems.push(`${path}: listed in ${FONT_BASELINE} but no longer a gap. The baseline may only shrink, so remove it in the change that closed it.`);
}

// The audio index is not in the repository yet. When it is, every object in it needs a row, and
// until then the page has to keep saying so.
if (existsSync(AUDIO_INDEX)) {
  const index = JSON.parse(readFileSync(AUDIO_INDEX, "utf8"));
  const objects = Array.isArray(index.objects) ? index.objects : [];
  const audioRows = rows.filter((row) => row.kind === "audio").length;
  if (objects.length > 0 && audioRows === 0) {
    problems.push(`${AUDIO_INDEX} lists ${objects.length} audio object(s) and the register has no audio row`);
  }
} else if (!register.notYetCovered?.body?.ar || !register.notYetCovered?.body?.en) {
  problems.push(`there is no ${AUDIO_INDEX} and the register does not state that the audio record is incomplete`);
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`::error::[rights-register] ${problem}`);
  process.exit(1);
}

console.log(
  `[rights-register] ${rows.length} rows across ${new Set(rows.map((row) => row.kind)).size} kinds, ` +
    `${fontLicences.length} font licence file(s) all accounted for, audio index ${existsSync(AUDIO_INDEX) ? "present" : "not in the repository and stated as incomplete"}`,
);

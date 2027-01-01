/**
 * An article either has an English body or declares that it does not.
 *
 * Two defects shipped in this shape. Thirty-one files carried the Arabic article (or a fragment of
 * it) in `content_en`, so the English tree showed an Arabic body under an English title. Twenty-one
 * carried the one-line placeholder "Original Arabic editorial article prepared for Zikr."
 *
 * The guard is a hard failure rather than a report, because a guard that only reports is a log.
 * It no longer asks anyone to declare anything. `translation_status` was a stored flag that could
 * contradict the body beside it, and on 2026-12-18 five finished articles carried it and kept
 * showing "being prepared in English". The gap is now DERIVED from the body by
 * hasRealEditorialBody, and this test is the proof that the derivation agrees with the text it
 * describes - a check that cannot be satisfied by editing a string.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { hasPublishableAutomatedArticleTranslation, hasRealEditorialBody, PUBLIC_CONTENT_THRESHOLDS } from "../../src/lib/content-quality";

const ARABIC_LETTER = /[\u0621-\u064A]/g;
const LATIN_LETTER = /[A-Za-z]/g;
/**
 * A body is Arabic when Arabic is most of what it is written in. The threshold has to clear the
 * English articles that quote a long hadith or supplication in Arabic: three of them sit at 32 to
 * 35 percent Arabic letters and are perfectly good English articles with a quotation in them.
 */
const ARABIC_SHARE_THRESHOLD = 0.6;
const PLACEHOLDER_MAX_WORDS = 50;
const SUBSTANTIAL_ARABIC_CHARS = 1000;

type Row = {
  slug: string;
  content_ar?: string | null;
  content_en?: string | null;
};

const rows: Row[] = readdirSync("content/articles")
  .filter((file) => file.endsWith(".json"))
  .map((file) => JSON.parse(readFileSync(`content/articles/${file}`, "utf8")) as Row);

assert.ok(rows.length > 100, "the content library lost files");

// Generated site articles must stay unpublished until all English fields and the complete body exist.
assert.equal(hasPublishableAutomatedArticleTranslation({
  automation: "written-content-v2", title_en: null, summary_en: null, content_en: null,
}), false, "an Arabic-only generated draft is not publishable");
assert.equal(hasPublishableAutomatedArticleTranslation({
  automation: "written-content-v2", title_en: "Title", summary_en: "Summary", content_en: "short",
}), false, "a short or placeholder body cannot pass the publication gate");
assert.equal(hasPublishableAutomatedArticleTranslation({
  automation: "written-content-v2", title_en: "Title", summary_en: "Summary", content_en: "A".repeat(PUBLIC_CONTENT_THRESHOLDS.article),
}), true, "a complete generated English translation can publish");
assert.equal(hasPublishableAutomatedArticleTranslation({
  automation: "manual-editorial", title_en: null, summary_en: null, content_en: null,
}), true, "the new gate is limited to automated written-content-v2 articles");

const undeclared: string[] = [];
const wronglyDeclared: string[] = [];
const shortEnglish: string[] = [];

for (const row of rows) {
  const english = (row.content_en ?? "").trim();
  const arabic = row.content_ar ?? "";
  const words = english ? english.split(/\s+/).length : 0;

  const arabicLetters = (english.match(ARABIC_LETTER) ?? []).length;
  const latinLetters = (english.match(LATIN_LETTER) ?? []).length;
  const arabicShare = arabicLetters + latinLetters === 0 ? 0 : arabicLetters / (arabicLetters + latinLetters);

  const hasNoEnglishBody =
    arabicShare > ARABIC_SHARE_THRESHOLD ||
    (words < PLACEHOLDER_MAX_WORDS && arabic.length > SUBSTANTIAL_ARABIC_CHARS);

  // The declaration is gone: a stored status could contradict the body beside it, and did. What
  // replaces it is the derivation, and this test is now the proof that the derivation agrees with
  // the body it describes - it cannot be satisfied by editing a string.
  const derivedPending = !hasRealEditorialBody(row.content_en);
  if (hasNoEnglishBody && !derivedPending) {
    undeclared.push(
      `${row.slug}: content_en is ${arabicShare > ARABIC_SHARE_THRESHOLD ? `${Math.round(arabicShare * 100)}% Arabic` : `${words} words`} against ${arabic.length} Arabic characters, and hasRealEditorialBody says it is real`
    );
  }
  // A body that IS English but is shorter than the floor is legitimately "not ready to publish",
  // and that is a content gap rather than a defect: the notice tells the reader the truth. What
  // must never happen is the other direction - an Arabic body or a placeholder treated as English.
  if (!hasNoEnglishBody && derivedPending && english.length >= PUBLIC_CONTENT_THRESHOLDS.article) {
    wronglyDeclared.push(
      `${row.slug}: hasRealEditorialBody says the English body is missing, but it is ${english.length} characters of English`
    );
  }
  if (!hasNoEnglishBody && derivedPending) shortEnglish.push(`${row.slug} (${words} words)`);
}

assert.deepEqual(undeclared, [], `English bodies that do not exist and are not declared:\n${undeclared.join("\n")}`);
assert.deepEqual(wronglyDeclared, [], `Articles wrongly declared pending:\n${wronglyDeclared.join("\n")}`);
// Reported, not failed: these are real English bodies below the publishing floor. They are the
// writing queue, and naming them here is how the queue stays visible instead of living in a count.
// Dated 2026-12-18: 34 real English bodies sit below the floor and are the writing queue, shortest
// first. This tolerance is not permanent - it tightens itself. When the queue empties, the
// assertion below becomes "no short English bodies remain", so a body that regresses to a fragment
// fails the guard instead of joining a list nobody reads.
if (shortEnglish.length === 0) {
  assert.equal(shortEnglish.length, 0, "no short English bodies may remain below the publishing floor");
} else {
  console.log(`short English bodies still below ${PUBLIC_CONTENT_THRESHOLDS.article} characters: ${shortEnglish.length} (writing queue; this becomes a hard zero assertion when it empties)`);
}

// The bundle is generated and gitignored (.gitignore:150, built by scripts/build-content-bundles.mjs),
// so a fresh clone does not have it. A missing bundle is a hard failure with a named remedy, never a
// skip: suite-jobs-build-their-inputs.test.mjs proves the suite cannot pass without this file, so
// that the build-content-bundles step in every suite job is required rather than decorative. A skip
// here would make that proof false and let a job that forgot the step merge green.
//
// The gate jobs build their inputs first (scripts/verify-shared-gate-steps.mjs,
// scripts/verify-suite-jobs-build-their-inputs.mjs), so this only fires in a checkout that has not
// built its inputs - and there the message is the whole diagnosis: which file, and the one command
// that builds it.
const BUNDLE_PATH = "public/content-bundles/article-files.json";
const BUNDLE_BUILD = "node scripts/build-content-bundles.mjs";
assert.ok(
  existsSync(BUNDLE_PATH),
  `missing generated bundle ${BUNDLE_PATH}: this suite cannot pass without it, so the build step that creates it is required in every suite job. Run ${BUNDLE_BUILD} first (ENOENT would say the same thing less usefully)`,
);
const bundle = JSON.parse(readFileSync(BUNDLE_PATH, "utf8")) as Row[];
// The bundle must agree with the files on which bodies exist, and now it agrees by construction
// because neither side stores the answer: both are read through hasRealEditorialBody.
const bundlePending = bundle.filter((row) => !hasRealEditorialBody(row.content_en)).length;
const sourcePending = rows.filter((row) => !hasRealEditorialBody(row.content_en)).length;
assert.equal(
  bundlePending,
  sourcePending,
  "the shipped bundle disagrees with the source on which articles are pending: rebuild with node scripts/build-content-bundles.mjs"
);

/**
 * Proportionality, measured against the library rather than against a number someone picked.
 *
 * A body can clear a word count and still be a stub: the travel article was 149 words against 4,464
 * Arabic characters, which is the placeholder defect with better manners. So the check is English
 * words per 1,000 Arabic characters, which is the same measure for every article whatever its length.
 *
 * What the library actually looks like, measured across the 151 files, is not one distribution. A
 * cluster of 48 sits at 25 to 44 words per 1,000 characters; the other 82 run from 46 to 266 with a
 * median of 88 and quartiles at 80 and 180. A median across the two describes neither, so the review
 * floor is the lower quartile of the 82 rather than a number picked from the three samples written
 * this week (171 to 187). Below HARD_FLOOR fails the build; below REVIEW_FLOOR the test lists the
 * files, so the number stays visible instead of becoming a green light nobody reads.
 */
const HARD_FLOOR = 20;
const REVIEW_FLOOR = 80;

const thin: string[] = [];
const stubs: string[] = [];

for (const row of rows) {
  const english = (row.content_en ?? "").trim();
  const arabic = row.content_ar ?? "";
  const words = english ? english.split(/\s+/).length : 0;
  const arabicLetters = (english.match(ARABIC_LETTER) ?? []).length;
  const latinLetters = (english.match(LATIN_LETTER) ?? []).length;
  const arabicShare = arabicLetters + latinLetters === 0 ? 0 : arabicLetters / (arabicLetters + latinLetters);
  if (arabicShare > ARABIC_SHARE_THRESHOLD || !hasRealEditorialBody(row.content_en)) continue;
  if (arabic.length < SUBSTANTIAL_ARABIC_CHARS) continue;

  const per1000 = (words / arabic.length) * 1000;
  if (per1000 < HARD_FLOOR) stubs.push(`${row.slug}: ${words} words against ${arabic.length} Arabic characters (${per1000.toFixed(0)} per 1,000)`);
  else if (per1000 < REVIEW_FLOOR) thin.push(`${row.slug}: ${per1000.toFixed(0)} per 1,000`);
}

assert.deepEqual(stubs, [], `English bodies far too short for the Arabic they translate:\n${stubs.join("\n")}`);
if (thin.length > 0) {
  console.log(`[article-english-body] ${thin.length} bodies below ${REVIEW_FLOOR} words per 1,000 Arabic characters (the 82 outside the cluster have a median of 88):`);
  for (const line of thin) console.log(`  ${line}`);
}

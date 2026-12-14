/**
 * An article either has an English body or declares that it does not.
 *
 * Two defects shipped in this shape. Thirty-one files carried the Arabic article (or a fragment of
 * it) in `content_en`, so the English tree showed an Arabic body under an English title. Twenty-one
 * carried the one-line placeholder "Original Arabic editorial article prepared for Zikr."
 *
 * The guard is a hard failure rather than a report, because a guard that only reports is a log.
 * To keep it from blocking on the 52 files that are known gaps, the gap has to be declared in the
 * data: `translation_status: "pending_en"`. The guard is satisfied by someone saying so on purpose,
 * never by silence. It also refuses the declaration on an article whose English body is real, so the
 * field cannot be used to hide finished work.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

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
const PENDING = "pending_en";

type Row = {
  slug: string;
  content_ar?: string | null;
  content_en?: string | null;
  translation_status?: string | null;
};

const rows: Row[] = readdirSync("content/articles")
  .filter((file) => file.endsWith(".json"))
  .map((file) => JSON.parse(readFileSync(`content/articles/${file}`, "utf8")) as Row);

assert.ok(rows.length > 100, "the content library lost files");

const undeclared: string[] = [];
const wronglyDeclared: string[] = [];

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

  const declared = row.translation_status === PENDING;

  if (hasNoEnglishBody && !declared) {
    undeclared.push(
      `${row.slug}: content_en is ${arabicShare > ARABIC_SHARE_THRESHOLD ? `${Math.round(arabicShare * 100)}% Arabic` : `${words} words`} against ${arabic.length} Arabic characters, and it is not marked translation_status: "${PENDING}"`
    );
  }
  if (!hasNoEnglishBody && declared) {
    wronglyDeclared.push(
      `${row.slug}: marked "${PENDING}" but its English body is real (${words} words), so the declaration would hide finished work`
    );
  }
}

assert.deepEqual(undeclared, [], `English bodies that do not exist and are not declared:\n${undeclared.join("\n")}`);
assert.deepEqual(wronglyDeclared, [], `Articles wrongly declared pending:\n${wronglyDeclared.join("\n")}`);

const bundle = JSON.parse(
  readFileSync("public/content-bundles/article-files.json", "utf8")
) as Row[];
const bundlePending = bundle.filter((row) => row.translation_status === PENDING).length;
const sourcePending = rows.filter((row) => row.translation_status === PENDING).length;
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
  if (arabicShare > ARABIC_SHARE_THRESHOLD || row.translation_status === PENDING) continue;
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

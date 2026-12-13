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

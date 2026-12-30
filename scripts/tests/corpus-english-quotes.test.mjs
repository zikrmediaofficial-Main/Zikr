import assert from "node:assert/strict";
import test from "node:test";

import { normalise } from "../verify-corpus-quotes.mjs";
import { citedHadith, inspectEntry, spansIn } from "../verify-english-quotes.mjs";

// The English-body check, and the four things it must do:
//   1. a span found on the entry's stored pages passes;
//   2. a span that is on no stored page and has no hadith to resolve against fails;
//   3. a span whose hadith number resolves AND whose words match passes — the number is what
//      makes it checkable, not what makes it checked;
//   4. a span whose hadith number resolves but whose words are not that hadith's fails, because a
//      number wrapped around invented words looks verified and is worse than no citation.

const stored = normalise("قال رسول الله صلى الله عليه وسلم أنتم خير أهل الأرض وقال في حديث آخر ما لقيت من قومك كان أشد منه");

const entry = (bodyEn) => ({ slug: "fixture", stations: [{ order: 1, title_en: "The events", body_en: bodyEn }] });

test("a span on the stored page passes", () => {
  const result = inspectEntry(entry("He said: «أنتم خير أهل الأرض»."), "fixture.json", stored);
  assert.equal(result.failures.length, 0);
  assert.equal(result.verifiedByPage, 1);
});

test("a span with nothing behind it fails", () => {
  const result = inspectEntry(entry("He said: «كلام ليس في الصفحة»."), "fixture.json", stored);
  assert.equal(result.failures.length, 1);
  assert.match(result.failures[0], /no hadith to resolve/);
});

test("a span resolved by its hadith number and matching words passes", () => {
  const result = inspectEntry(entry("He said: «أنتم خير أهل الأرض» (al-Bukhari, 4154)."), "fixture.json", "");
  assert.equal(result.failures.length, 0);
  assert.equal(result.verifiedByHadith, 1);
});

test("a hadith number that resolves around words that are not its words fails", () => {
  const result = inspectEntry(entry("He said: «ما لقيت من قومك كان أشدّ منه يوم العقبة» (al-Bukhari, 4154)."), "fixture.json", "");
  assert.equal(result.failures.length, 1);
  assert.match(result.failures[0], /resolves, but its words are not this span/);
});

test("a number the stored corpus does not hold fails rather than passing quietly", () => {
  const result = inspectEntry(entry("He said: «أنتم خير أهل الأرض» (Muslim, 999999)."), "fixture.json", "");
  assert.equal(result.failures.length, 1);
  assert.match(result.failures[0], /not in the stored hadith corpus/);
});

test("spansIn reads every span, including short ones", () => {
  assert.deepEqual(spansIn("«نعم» و«كلام طويل»").map((span) => span.text), ["نعم", "كلام طويل"]);
});

test("citedHadith reads the book and the number, Arabic or Latin", () => {
  assert.deepEqual(citedHadith("(al-Bukhari, 4154)"), { book: "bukhari", number: "4154" });
  assert.deepEqual(citedHadith("(مسلم ١١٦٢)"), { book: "muslim", number: "1162" });
  assert.equal(citedHadith("no number here"), null);
});

// The field matters more than the comment. A stored page carries two numbers: `page`, the printed
// page a reader can turn to, and `page_id`, an internal id that does not agree with it (abyssinia:
// page 321, page_id 344). Both the checker's author and the agent who wrote it read page_id once
// and produced sixteen defects that were not there. So this test pins the field by construction:
// a citation to the printed page passes, and a citation to the page_id fails on the same fixture.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

function fixture(bodyEn) {
  const root = mkdtempSync(join(tmpdir(), "english-quotes-"));
  const dir = join(root, "seerah");
  mkdirSync(join(dir, "sources"), { recursive: true });
  writeFileSync(
    join(dir, "fixture.json"),
    JSON.stringify({
      slug: "fixture",
      stations: [{ order: 1, title_en: "The events", body_en: bodyEn }],
    }),
  );
  writeFileSync(
    join(dir, "sources", "fixture-hisham.json"),
    JSON.stringify({
      work: "السيرة النبوية لابن هشام",
      locator: "ج١ ص٣٢١",
      pages: [{ page: "321", page_id: "344", text: "قال لهم لو خرجتم إلى أرض الحبشة فإن بها ملكا لا يظلم عنده أحد" }],
    }),
  );
  return root;
}

function run(root) {
  try {
    const out = execFileSync("node", ["scripts/verify-english-quotes.mjs", "--dir", relative(process.cwd(), root)], { encoding: "utf8" });
    return { code: 0, out };
  } catch (error) {
    return { code: error.status ?? 1, out: String(error.stdout ?? "") };
  }
}

test("a citation to the printed page is checked against the text and passes", () => {
  const root = fixture("He said to them: «لو خرجتم إلى أرض الحبشة، فإن بها ملكًا لا يظلم عنده أحد» (Ibn Hisham, vol. 1, p. 321).");
  const { code, out } = run(root);
  assert.equal(code, 0, out);
  assert.match(out, /1 on their stored pages/);
});

test("a citation to the page_id instead of the printed page fails", () => {
  const root = fixture("He said to them: «كلام ليس على الصفحة» (Ibn Hisham, vol. 1, p. 344).");
  const { code, out } = run(root);
  assert.equal(code, 1);
  assert.match(out, /cites p\. 344, which the entry does not store/);
});

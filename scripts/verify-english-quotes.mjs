#!/usr/bin/env node
/**
 * فحص الاقتباس في المتن الإنجليزي.
 *
 * المتن الإنجليزي يحمل اقتباسات عربية من عند نفسه، وفاحص الاقتباس يقرأ المتن العربي وحده، فلم يكن
 * شيء يطابقها بالنص المخزّن. قِيس في ٢٠٢٦-١٢-٣٠: ٢٢ مدخلًا تحمل ٢٣٢ مقطعًا في متونها الإنجليزية،
 * ٥٢ منها ليست على صفحتها المخزّنة.
 *
 * القاعدة: كل «» في المتن الإنجليزي لا بد أن تُحلّ إلى نصّ مخزّن — إمّا صفحة من نطاق المدخل، وإمّا
 * حديث في مجموعة الحديث المخزّنة في الشجرة (public/offline-content/v1/hadith) إذا كان بجانبه رقمه،
 * بشرط مطابقة اللفظ لا مجرد وجود الرقم. والرقم وحده لا يوثّق: رقمٌ يُحلّ إلى حديثٍ ألفاظه ليست
 * ألفاظه أسوأ من رقمٍ غائب، لأنه يبدو موثَّقًا.
 *
 * والمدخل بلا نطاق مخزّن **فشل** لا تخطٍّ، كما في فاحص الاقتباس العربي: الفاحص الذي يمرّ على ما
 * لا يستطيع قراءته ويعلن صفرًا فاحصٌ لا يُوثق به.
 *
 * الاستعمال: node scripts/verify-english-quotes.mjs [--dir content/narrative-corpus] [--json]
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative } from "node:path";

import { normalise, holdsQuote, quoteSegments } from "./verify-corpus-quotes.mjs";

const ROOT = process.cwd();
const argDir = process.argv.indexOf("--dir");
const BASE = argDir > -1 ? join(ROOT, process.argv[argDir + 1]) : join(ROOT, "content", "narrative-corpus");
const HADITH_DIR = join(ROOT, "public", "offline-content", "v1", "hadith");
const NUMBER_MAP = join(ROOT, "content", "narrative-corpus", "hadith-number-map.json");
const asJson = process.argv.includes("--json");

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const toAscii = (value) => String(value ?? "").replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));

/** كل «» في النص، بأي طول: القوس دعوى نقل، وقصر العبارة لا يجعلها أقلّ. */
export function spansIn(text) {
  const out = [];
  for (const match of String(text ?? "").matchAll(/«([^»]*)»/g)) out.push({ text: match[1], index: match.index });
  return out;
}

/** رقم حديث مذكور قريب من الاقتباس، إن كان. */
export function citedHadith(around) {
  const match = String(around ?? "").match(/(bukhari|muslim|البخاري|مسلم)[^0-9٠-٩]{0,12}([٠-٩0-9]{1,4})/i);
  if (!match) return null;
  const book = /muslim|مسلم/i.test(match[1]) ? "muslim" : "bukhari";
  return { book, number: toAscii(match[2]) };
}

/** أرقام الصفحات المطبوعة المذكورة قرب الاقتباس. */
export function citedPages(around) {
  return [...String(around ?? "").matchAll(/pp?\.\s*([٠-٩0-9]{1,4})(?:\s*[-–]\s*([٠-٩0-9]{1,4}))?/g)]
    .flatMap((match) => [toAscii(match[1]), match[2] ? toAscii(match[2]) : null])
    .filter(Boolean);
}

/**
 * خريطة رقم الحديث المعياري (sunnah.com) إلى رقم النسخة المخزّنة في الشجرة.
 *
 * المجموعة المخزّنة بُنيت من hadith-api، وأرقامها ليست أرقام sunnah.com في مسلم (الحديث الأول في
 * الوحي: ٢٣١ هنا، ١٦٠ هناك). فالاقتباس الذي يذكر رقمًا معياريًا يُحلّ أولًا على النسخة المخزّنة،
 * فإن لم يوافقه لفظًا بحث في هذه الخريطة. والخريطة لا تُملأ بالاستنتاج: كل صف فيها عُثر عليه
 * بمطابقة ألفاظ الاقتباس في المخزّن، ومعه دليله في content/narrative-corpus/hadith-number-map.json.
 */
let numberMap = null;
export function mappedNumber(book, number) {
  if (!numberMap) {
    try {
      numberMap = JSON.parse(readFileSync(NUMBER_MAP, "utf8"));
    } catch {
      numberMap = { books: {} };
    }
  }
  return numberMap.books?.[book]?.standard_to_corpus?.[String(number)] ?? null;
}

const hadithCache = new Map();
/** نص الحديث من المجموعة المخزّنة في الشجرة، أو null إذا لم يكن فيها. */
export function storedHadithTexts(book, number) {
  if (!hadithCache.has(book)) {
    try {
      const list = JSON.parse(readFileSync(join(HADITH_DIR, `${book}.json`), "utf8"));
      const byNumber = new Map();
      for (const row of list) if (!byNumber.has(String(row.hadith_number))) byNumber.set(String(row.hadith_number), row);
      hadithCache.set(book, byNumber);
    } catch {
      hadithCache.set(book, new Map());
    }
  }
  const texts = [];
  const direct = hadithCache.get(book).get(String(number));
  if (direct) texts.push(normalise(direct.text_ar ?? ""));
  const mapped = mappedNumber(book, number);
  const viaMap = mapped ? hadithCache.get(book).get(String(mapped)) : null;
  if (viaMap) texts.push(normalise(viaMap.text_ar ?? ""));
  return texts;
}

function walk(dir, skipSources) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (skipSources && name === "sources") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path, skipSources));
    else if (name.endsWith(".json")) out.push(path);
  }
  return out;
}

function storedText(sourcesDir, slug, entrySlugs) {
  let text = "";
  let files = [];
  let printed = new Set();
  try {
    files = walk(sourcesDir, false);
  } catch {
    return { text, files, printed };
  }
  const own = files.filter((file) => basename(file).startsWith(`${slug}-`));
  const dirIsScoped = files.some((file) => entrySlugs.some((name) => basename(file).startsWith(`${name}-`)));
  const chosen = own.length > 0 ? own : dirIsScoped ? [] : files;
  for (const file of chosen) {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    for (const page of parsed.pages ?? []) {
      text += ` ${page.text ?? ""}`;
      // الصفحة المطبوعة هي `page`؛ و`page_id` معرّف داخلي لا يوافق الترقيم المطبوع
      // (abyssinia: page 321, page_id 344). الفحص على المطبوع، والاختبار في
      // corpus-english-quotes.test.mjs يقرأ page_id عمدًا ويفشل.
      if (page.page != null) printed.add(toAscii(page.page));
    }
  }
  return { text: normalise(text), files: chosen, printed };
}

/** يفحص مدخلًا واحدًا: كل مقطع في متنه الإنجليزي، وعلامته. */
export function inspectEntry(entry, file = "", stored = "", printedPages = null) {
  const failures = [];
  let spans = 0;
  let verifiedByPage = 0;
  let verifiedByHadith = 0;
  for (const station of entry?.stations ?? []) {
    const body = String(station.body_en ?? "");
    if (!body.includes("«")) continue;
    for (const span of spansIn(body)) {
      spans += 1;
      const where = `${file} · station ${station.order ?? "?"} (${station.title_en ?? station.title ?? ""})`;
      const segments = quoteSegments(span.text);
      const onPage = segments.every((part) => holdsQuote(stored, normalise(part)).found);
      if (onPage) {
        verifiedByPage += 1;
        continue;
      }
      const around = body.slice(Math.max(0, span.index - 200), span.index + span.text.length + 200);
      const cited = citedHadith(around);
      if (cited) {
        const texts = storedHadithTexts(cited.book, cited.number);
        if (texts.some((text) => segments.every((part) => holdsQuote(text, normalise(part)).found))) {
          verifiedByHadith += 1;
          continue;
        }
        failures.push(
          texts.length
            ? `${where}: ${cited.book} ${cited.number} resolves, but its words are not this span: ${span.text.slice(0, 60)}`
            : `${where}: cites ${cited.book} ${cited.number}, which is not in the stored hadith corpus, and the words are not on the entry's stored pages: ${span.text.slice(0, 60)}`,
        );
        continue;
      }
      const pages = citedPages(around);
      const missing = printedPages ? pages.filter((page) => !printedPages.has(page)) : [];
      failures.push(
        missing.length
          ? `${where}: cites p. ${missing.join(", ")}, which the entry does not store, and the words are not on its stored pages: ${span.text.slice(0, 60)}`
          : `${where}: not on the entry's stored pages and no hadith to resolve it against: ${span.text.slice(0, 60)}`,
      );
    }
  }
  return { spans, verifiedByPage, verifiedByHadith, failures };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = walk(BASE, true).filter((file) => {
    try {
      const doc = JSON.parse(readFileSync(file, "utf8"));
      return Array.isArray(doc?.stations);
    } catch {
      return false;
    }
  });
  const slugsByDir = new Map();
  for (const file of files) {
    const dir = join(file, "..");
    let slug = basename(file, ".json");
    try {
      slug = String(JSON.parse(readFileSync(file, "utf8")).slug ?? slug);
    } catch {
      /* مدخل غير صالح يُفشل نفسه في الفحص الآخر */
    }
    if (!slugsByDir.has(dir)) slugsByDir.set(dir, []);
    slugsByDir.get(dir).push(slug);
  }
  const results = files.map((file) => {
    const entry = JSON.parse(readFileSync(file, "utf8"));
    const dir = join(file, "..");
    const slug = String(entry.slug ?? basename(file, ".json"));
    const rel = relative(ROOT, file).split("\\").join("/");
    const { text, files: sourceFiles, printed } = storedText(join(dir, "sources"), slug, slugsByDir.get(dir) ?? []);
    if (sourceFiles.length === 0) {
      const englishSpans = (entry.stations ?? []).reduce((total, station) => total + spansIn(station.body_en ?? "").length, 0);
      return {
        file: rel,
        spans: englishSpans,
        verifiedByPage: 0,
        verifiedByHadith: 0,
        failures: englishSpans > 0 ? [`${rel}: لا نطاق مخزّن لهذا المدخل، و${englishSpans} مقطعًا في متنه الإنجليزي بلا فحص`] : [],
      };
    }
    return { file: rel, ...inspectEntry(entry, rel, text, printed) };
  });
  const failing = results.filter((result) => result.failures.length > 0);
  if (asJson) {
    console.log(JSON.stringify({ entries: results.length, failing: failing.length, results }, null, 2));
  } else {
    for (const result of failing) {
      for (const failure of result.failures) console.log(`FAIL ${failure}`);
    }
    const sum = (key) => results.reduce((total, result) => total + result[key], 0);
    console.log(
      `english bodies: ${results.length} entries · ${sum("spans")} quoted spans · ` +
        `${sum("verifiedByPage")} on their stored pages · ${sum("verifiedByHadith")} resolved to a stored hadith · ` +
        `${failing.length} failing`,
    );
  }
  process.exit(failing.length ? 1 : 0);
}

#!/usr/bin/env node
/**
 * فحص الاقتباس في متن المدخل على النص المخزّن الذي كُتب عليه.
 *
 * كل ما بين «» في محطات المدخل يُطابَق بنص الصفحات المخزّنة تحت sources/، بعد تجريد التشكيل
 * وتوحيد الألف والياء والتاء المربوطة وحذف علامات الترقيم. والغرض ليس تجميل النص، بل منع
 * نقلٍ لم يُقرأ: اقتباسٌ لا يوجد في الصفحة التي تُحيل إليه إحالته عيبٌ يُفشل المدخل.
 *
 * قاعدة كتبت بعد أن وقع عيبها: الفاحص الذي يتخطى ما لا يستطيع قراءته ويعلن «صفر فشل» فاحصٌ
 * يُوثق به ولا يجوز أن يُوثق به. وقع هذا مرتين في يوم واحد: ثمانية مداخل علماء مصادرها بأسماء
 * الأعمال لا بأسماء المداخل، فكان فاحص الإحالة يتخطاها كلها ويطبع صفرًا؛ وعشرة مداخل ماتت حزم
 * مصادرها مع بيئة سابقة، فكان الفحص يعدّها «خارج النطاق» ويمضي. المدخل الذي لا نطاق مخزّن له
 * اليوم **فشل** لا تخطٍّ، والدَين القائم مسمّى في NO_RANGE_DEBT حتى يُشطب.
 *
 * الاستعمال: node scripts/verify-corpus-quotes.mjs [--dir content/narrative-corpus] [--json]
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative } from "node:path";

const ROOT = process.cwd();
const argDir = process.argv.indexOf("--dir");
const BASE = argDir > -1 ? join(ROOT, process.argv[argDir + 1]) : join(ROOT, "content", "narrative-corpus");
const asJson = process.argv.includes("--json");

export function normalise(text) {
  return String(text ?? "")
    .normalize("NFKC")
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/\uFDFA|\uFDFB/g, "")
    .replace(/[أإآٱ]/g, "ا")
    // الهمزة المفردة تُحذف: الرسم القرآني يكتب «ءَالِ فِرْعَوْنَ» والصفحة تكتب «آل فرعون»، فتبقى
    // الهمزة وحدها فاصلًا يمنع المطابقة. وحذفها لا يخلط كلمتين، لأنها لا تقع إلا في أول الكلمة
    // أو وسطها حيث تكتب الصفحة ألفًا أو ياءً.
    .replace(/\u0621/g, "")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[^\u0621-\u064A0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** الاقتباسات: ما بين «» فقط. */
export function quotesIn(text) {
  const out = [];
  for (const match of String(text ?? "").matchAll(/«([^»]{4,})»/g)) out.push(match[1]);
  return out;
}

/**
 * أجزاء الاقتباس الموصول بعلامة حذف.
 *
 * كان الحذف داخل «» عيبًا يُفشل المدخل، لأن النقل الموصول ليس نقلًا. والعلة صحيحة في موضعها:
 * اقتباس نصفه من الصفحة ونصفه من الذاكرة لا يُفحص. لكن الحذف نفسه من صنعة المصنّف — ابن كثير
 * يختصر الحديث فيكتب «...» — فمنعُه يمنع نقل اختصاره الأمين. فالعلاج أن يُفحص كل جزء على حِدة:
 * الحذف يبقى، وما بينه وبين طرفيه يُطابَق بالنص المخزّن، فاقتباس فيه جزءٌ ليس في الصفحة يسقط.
 */
/**
 * هل النص المخزّن يحمل هذا الاقتباس؟
 *
 * المقارنة الأولى حرفية على النص المطبَّع. فإن لم تصدق، جاز أن يكون الفرق في موضع الفصل لا في
 * الحروف: «يابن الخطاب» في المطبوع و«يا ابن الخطاب» في النقل كلمتان بحروف واحدة.
 *
 * والرخصة ضيقة بشروط ثلاثة، لأن الفصل في العربية ليس طباعةً محضة: «إنما» و«إن ما» كلمتان
 * مختلفتان في المعنى، وحروفهما واحدة. فتُقبل إزاحة الفصل فقط إذا كان الحرف الزائد على أحد
 * الطرفين **أداةً** من الأدوات التي تُوصل في الرسم: يا، ها، ال، و، ف، ب، ك، ل، س. فإن كان
 * الزائد غير أداة — مثل «ما» في «إن ما» — لم تُقبل، والاقتباس فاشل.
 */
const CLITICS = new Set(["يا", "ها", "ال", "و", "ف", "ب", "ك", "ل", "س", "أ"]);

export function holdsQuote(haystack, needle) {
  if (!needle) return { found: false, spacingOnly: false };
  if (haystack.includes(needle)) return { found: true, spacingOnly: false };
  const qFlat = needle.replace(/ /g, "");
  const qTokens = needle.split(" ").filter(Boolean);
  const words = haystack.split(" ");
  for (let i = 0; i < words.length; i += 1) {
    let built = "";
    let j = i;
    while (j < words.length && built.length < qFlat.length) {
      built += words[j];
      j += 1;
    }
    if (built !== qFlat) continue;
    const windowTokens = words.slice(i, j);
    if (windowTokens.length === qTokens.length) return { found: true, spacingOnly: false };
    const longer = windowTokens.length > qTokens.length ? windowTokens : qTokens;
    const shorter = windowTokens.length > qTokens.length ? qTokens : windowTokens;
    const kept = longer.filter((token) => !CLITICS.has(token));
    if (kept.length === shorter.length && kept.join("") === shorter.join("")) return { found: true, spacingOnly: true };
  }
  return { found: false, spacingOnly: false };
}

export function quoteSegments(quote) {
  return String(quote ?? "")
    .split(/\.{2,}|…/)
    .map((part) => part.trim())
    .filter((part) => normalise(part).length >= 8);
}

function walk(dir, skipSources) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (skipSources && name === "sources") continue;
      out.push(...walk(full, skipSources));
    } else if (name.endsWith(".json")) out.push(full);
  }
  return out;
}

/**
 * نطاق الفحص لمدخل واحد.
 *
 * مصادر القسم إمّا مشتركة (ملفات بأسماء الأعمال، كما في العلماء) وإمّا مقيّدة بمدخل
 * (ملفات تبدأ باسم المدخل، كما في الغزوات). والقاعدة:
 *   - ملفات تبدأ بـ«<slug>-» ⇒ هذا نطاق المدخل وحده، ويُفحص عليها وحدها.
 *   - لا ملفات في المجلد ⇒ المدخل خارج الفحص، يُعلَن ولا يُمرَّر.
 *   - ملفات بلا اسم مدخل، ولا ملف في المجلد يحمل اسم مدخل ⇒ نطاق مشترك، يُفحص على الجميع.
 *   - ملفات بعضها باسم مداخل أخرى ولا شيء باسم هذا المدخل ⇒ يُتخطّى، لأن الفحص على نطاق
 *     غيره يمرّر اقتباسًا لم يُقرأ في موضعه.
 */
function storedText(sourcesDir, slug, entrySlugs) {
  let text = "";
  let files = [];
  try {
    files = walk(sourcesDir, false);
  } catch {
    return { text, files, scoped: false, pages: [] };
  }
  const own = files.filter((file) => basename(file).startsWith(`${slug}-`));
  const dirIsScoped = files.some((file) => entrySlugs.some((name) => basename(file).startsWith(`${name}-`)));
  const chosen = own.length > 0 ? own : dirIsScoped ? [] : files;
  const pages = [];
  for (const file of chosen) {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    for (const page of parsed.pages ?? []) {
      text += ` ${page.text ?? ""}`;
      pages.push({ file, page: page.page, ...pageShape(String(page.text ?? "")) });
    }
  }
  return { text: normalise(text), files: chosen, scoped: own.length > 0, pages };
}

/**
 * الصفحة المخزّنة مع خريطة مواضع: النص المطبَّع نفسه الذي يطبّعه الفحص، ومعه لكل حرف موضعه في
 * النص الخام. الخريطة ضرورية لسؤال الموضع: أين ينتهي الاقتباس في الصفحة نفسها.
 */
const DELETED_IN_PAGE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u0621\uFDFA\uFDFB]/;
function pageShape(raw) {
  const norm = [];
  const map = [];
  let pendingSpace = false;
  const text = String(raw ?? "").normalize("NFKC");
  for (let i = 0; i < text.length; i += 1) {
    let ch = text[i];
    if (DELETED_IN_PAGE.test(ch)) continue;
    if (/[أإآٱ]/.test(ch)) ch = "ا";
    else if (ch === "ى") ch = "ي";
    else if (ch === "ة") ch = "ه";
    else if (ch === "ؤ") ch = "و";
    else if (ch === "ئ") ch = "ي";
    if (!/[\u0621-\u064A0-9]/.test(ch)) {
      pendingSpace = norm.length > 0;
      continue;
    }
    if (pendingSpace && norm[norm.length - 1] !== " ") {
      norm.push(" ");
      map.push(i);
    }
    pendingSpace = false;
    norm.push(ch);
    map.push(i);
  }
  // النص المطبَّع بـNFKC هو مرجع المواضع، لأن الخريطة بُنيت عليه؛ قراءة الحرف التالي من
  // النص الخام قبل NFKC تُزيح الموضع حين يغيّر NFKC طول الرسم (ﷺ ونحوها).
  return { norm: norm.join(""), map, raw: text };
}

/**
 * هل ينتهي الاقتباس في وسط كلمة؟
 *
 * مطابقة الاقتباس بالصفحة تقول إن حروفه موجودة، ولا تقول أين يقف حدّه: «…فَجَ» تُطابَق لأن
 * «فَجَعَلُوا» تبدأ بها. فالاقتباس صحيح الحروف مقطوع الكلمة، وهو عيب لا يراه فحص الوجود، وأخطر
 * من النقص لأنه يُوهم أن النقل تامّ. فيُسأل الموضع: الحرف الذي يلي الاقتباس في الصفحة بعد إسقاط
 * التشكيل والهمزة المفردة؛ فإن كان حرفًا عربيًّا فالاقتباس قطع كلمة.
 *
 * ولا يُعدّ قطعًا إذا وُجد للاقتباس موضعٌ تامّ في الصفحة، لأن الاقتباس حينئذٍ منقولٌ كاملًا في
 * موضعه ولو صادف حروفه أولُ كلمةٍ أخرى.
 */
export function cutsWord(pages, needle) {
  const target = String(needle ?? "").trim();
  if (!target) return null;
  let truncated = null;
  let seen = false;
  for (const page of pages) {
    if (!page.norm) continue;
    let from = 0;
    for (;;) {
      const at = page.norm.indexOf(target, from);
      if (at < 0) break;
      from = at + 1;
      seen = true;
      const end = page.map[at + target.length - 1];
      let k = end + 1;
      while (k < page.raw.length && DELETED_IN_PAGE.test(page.raw[k])) k += 1;
      const next = page.raw[k] ?? "";
      if (!/[\u0621-\u064A]/.test(next)) return null;
      if (!truncated) {
        truncated = {
          file: page.file,
          page: page.page,
          next: page.raw.slice(k, k + 14).replace(/\s+/g, " "),
        };
      }
    }
  }
  return seen ? truncated : null;
}


/**
 * المداخل التي لا مقطع مخزّن لها: دَين مُعلَن، لا استثناء.
 *
 * كان الفحص يعدّها «خارج النطاق» ويمضي، فيمرّ التشغيل وهو يحمل عشرة مداخل لا يفحص اقتباساتها شيء.
 * وهذا هو العيب نفسه الذي بُني الفحص ليمنعه: دعوى تبدو مفحوصة لأن الفحص طبع سطرًا ومضى. فصار
 * المدخل بلا نطاق **فشلًا** يُفشل التشغيل، وهذه القائمة تسمّي الدَين القائم ليُعرف الجديد من القديم،
 * ولا تبيّض شيئًا: التشغيل يبقى فاشلًا حتى يُشطب آخر اسم منها بتخزين مقطعه.
 *
 * المصدر: تقرير ٢٠٢٦-١٢-٣٠ — عشر حزم مصادر لم تُدفع قط وماتت مع بيئة سابقة.
 */
const NO_RANGE_DEBT = new Set([
  "content/narrative-corpus/prophets/ibrahim.json",
  "content/narrative-corpus/prophets/lut.json",
  "content/narrative-corpus/prophets/musa.json",
  "content/narrative-corpus/prophets/shuayb.json",
  "content/narrative-corpus/prophets/yusuf.json",
  "content/narrative-corpus/seerah/abyssinia.json",
  "content/narrative-corpus/seerah/building-the-state.json",
  "content/narrative-corpus/seerah/farewell-and-death.json",
  "content/narrative-corpus/seerah/khaybar-and-mutah.json",
  "content/narrative-corpus/seerah/tabuk-and-delegations.json",
]);

export function inspectEntryFile(file, siblingSlugs = []) {
  const entry = JSON.parse(readFileSync(file, "utf8"));
  const dir = join(file, "..");
  const slug = String(entry.slug ?? basename(file, ".json"));
  const { text, files, pages } = storedText(join(dir, "sources"), slug, siblingSlugs);
  // لا نص مخزّن ⇒ لا فحص. المدخل الذي لم يُخزَّن له مقطع لا يُعدّ فاشلًا، بل خارج نطاق
  // الفحص حتى يُخزَّن مقطعه؛ والإعلان عن ذلك أصدق من تمرير اقتباس لم يُراجَع.
  if (files.length === 0) {
    const relativeFile = relative(ROOT, file).split(/[\\/]/).join("/");
    const known = NO_RANGE_DEBT.has(relativeFile);
    return {
      file: relativeFile,
      quotes: 0,
      sourceFiles: 0,
      skipped: true,
      noRange: true,
      failures: [
        known
          ? "لا مقطع مخزّن تحت sources/ — لا شيء يفحص اقتباسات هذا المدخل (دَين مُعلَن، يُشطب بتخزين مقطعه)"
          : "لا مقطع مخزّن تحت sources/ وليس في دَين ٢٠٢٦-١٢-٣٠ — مدخل بلا نطاق مخزّن، وهذا خطأ جديد",
      ],
    };
  }
  const haystack = text;
  const failures = [];
  let total = 0;
  let spacingOnly = 0;
  let cutWords = 0;
  const bodies = [
    ...(entry.stations ?? []).map(station => ({ where: `station ${station.order}`, body: station.body })),
    ...(entry.weak_reports ?? []).map((item, index) => ({ where: `weak ${index + 1}`, body: item.report })),
  ];
  for (const { where, body } of bodies) {
    for (const quote of quotesIn(body)) {
      total += 1;
      const segments = quoteSegments(quote);
      const results = segments.map((part) => holdsQuote(haystack, normalise(part)));
      const missing = segments.filter((_, index) => !results[index].found);
      spacingOnly += results.filter((result) => result.spacingOnly).length;
      if (missing.length > 0) {
        const which = missing.length === segments.length ? "لم يُوجد في النص المخزّن" : "جزء من الاقتباس لم يُوجد في النص المخزّن";
        failures.push(`${where}: ${which}: ${missing[0].slice(0, 60)}`);
        continue;
      }
      // الاقتباس موجود، ويُسأل بعد ذلك عن حدّه: هل قطع كلمة في الصفحة؟
      for (let index = 0; index < segments.length; index += 1) {
        if (!results[index].found || results[index].spacingOnly) continue;
        const cut = cutsWord(pages, normalise(segments[index]));
        if (!cut) continue;
        cutWords += 1;
        failures.push(
          `${where}: الاقتباس ينتهي في وسط الكلمة: …${segments[index].trim().slice(-40)} — ` +
            `الصفحة تكمل «${cut.next}» (${basename(cut.file)} ص${cut.page})`,
        );
      }
    }
  }
  return { file: relative(ROOT, file), quotes: total, failures, sourceFiles: files.length, skipped: false, spacingOnly, cutWords };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = walk(BASE, true)
    .filter(file => !file.includes(`${join("", "sources")}`))
    // ملفات ليست مداخل: الخريطة وغيرها من ملفات البيانات تحمل .json ولا محطات فيها، فعدّها
    // مدخلًا بلا نطاق مخزّن يعلن فشلًا كاذبًا.
    .filter((file) => {
      try {
        return Array.isArray(JSON.parse(readFileSync(file, "utf8"))?.stations);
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
      // مدخل غير صالح يُفشل نفسه في الفحص الآخر؛ هنا يكفي اسم الملف.
    }
    if (!slugsByDir.has(dir)) slugsByDir.set(dir, []);
    slugsByDir.get(dir).push(slug);
  }
  const results = files.map(file => inspectEntryFile(file, slugsByDir.get(join(file, "..")) ?? []));
  const failing = results.filter(result => result.failures.length > 0);

  if (asJson) {
    console.log(JSON.stringify({ entries: results.length, failing: failing.length, results }, null, 2));
  } else {
    for (const result of results) {
      if (result.skipped) {
        console.log(`FAIL ${result.file} — لا مقطع مخزّن تحت sources/`);
        for (const failure of result.failures) console.log(`     ${failure}`);
        continue;
      }
      const mark = result.failures.length ? "FAIL" : "ok  ";
      console.log(`${mark} ${result.file} — ${result.quotes} اقتباسًا، ${result.sourceFiles} ملف مصدر`);
      for (const failure of result.failures) console.log(`     ${failure}`);
    }
    const checked = results.filter(result => !result.skipped);
    const noRange = results.length - checked.length;
    const unknownRange = results.filter(result => result.noRange && !NO_RANGE_DEBT.has(result.file)).length;
    const quotes = checked.reduce((sum, result) => sum + result.quotes, 0);
    const spacingOnlyTotal = checked.reduce((sum, result) => sum + (result.spacingOnly ?? 0), 0);
    console.log(
      `corpus quotes: ${checked.length} entries checked · ${noRange} without a stored range ` +
        `(${noRange - unknownRange} known debt, ${unknownRange} new) · ${quotes} quoted spans · ` +
        `${spacingOnlyTotal} matched only after ignoring word division · ${failing.length} failing · ` +
        `المعدود: مقاطع من ٤ أحرف فأكثر في متن المحطات والتقارير الضعيفة، ولا يُقرأ المتن الإنجليزي`,
    );
  }
  process.exit(failing.length ? 1 : 0);
}

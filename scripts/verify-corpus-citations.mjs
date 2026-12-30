/**
 * فحص الإحالة: كل اقتباس يُطابَق بالصفحة التي في سطره، لا بكل ما خُزّن.
 *
 * فاحص الاقتباس يطابق «» بنصّ كل الصفحات المخزّنة للمدخل، فيمرّ اقتباسٌ صحيح النصّ
 * غلطَ الصفحة، وهذا ما وقع ثلاث مرات في يوم: البخاري ٥٣ ونظيره ٦٨٣٨، ثم ملفٌّ باسمٍ
 * لا يبدأ باسم المدخل، ثم «ج١ ص٤٢٠» واللفظ في ج٣ ص١١١٥. الإحالة الغلط في باب ديني
 * تُسقط قيمة المصدر كلّه ولو كان النصّ صحيحاً، فالصفحة تُفحص هنا لا تُفترض.
 *
 * الاستعمال: node scripts/verify-corpus-citations.mjs [--dir content/narrative-corpus] [--json]
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative } from "node:path";

const ROOT = process.cwd();
const argDir = process.argv.indexOf("--dir");
const BASE = argDir > -1 ? join(ROOT, process.argv[argDir + 1]) : join(ROOT, "content", "narrative-corpus");
const asJson = process.argv.includes("--json");

const AR = "٠١٢٣٤٥٦٧٨٩";
const toAscii = (value) => String(value ?? "").replace(/[٠-٩]/g, (d) => String(AR.indexOf(d)));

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

/** الاقتباسات مع القوس الذي يحمل الإحالة بعدها. */
/**
 * مطابقة الاقتباس بالصفحة: حرفية أولًا، ثم بلا فواصل.
 *
 * فصل الكلمات في المطبوع غير مستقر («يابن الخطاب» و«يا ابن الخطاب»)، وحروف الكلمة هي هي.
 * وإسقاط الفواصل لا يُمرّر حرفًا مختلفًا ولا ترتيبًا مختلفًا.
 */
export function holdsQuote(haystack, needle) {
  if (!needle) return false;
  if (haystack.includes(needle)) return true;
  const flat = (text) => text.replace(/ /g, "");
  return flat(haystack).includes(flat(needle));
}

/** أجزاء الاقتباس الموصول بعلامة حذف: كل جزء يُطابَق بالصفحة المُحالة على حِدة. */
export function quoteSegments(quote) {
  return String(quote ?? "")
    .split(/\.{2,}|…/)
    .map((part) => part.trim())
    .filter((part) => normalise(part).length >= 8);
}

export function citationsIn(body) {
  const out = [];
  const source = String(body ?? "");
  const re = /«([^»]{4,})»([^«]{0,90})/g;
  for (const match of source.matchAll(re)) {
    const quote = match[1];
    const tail = match[2] ?? "";
    const paren = tail.match(/\(([^)]{3,90})\)/);
    if (!paren) continue;
    out.push({ quote, citation: paren[1].trim() });
  }
  return out;
}

function parseCitation(citation) {
  const text = citation;
  const work = text.split("،")[0].trim();
  const workCandidates = text
    .split("،")
    .map((part) => part.trim())
    .filter((part) => part && !/^ج\s*[٠-٩0-9]/.test(part) && !/^ص\s*[٠-٩0-9]/.test(part) && !/^حديث/.test(part));
  const pages = [];
  for (const m of text.matchAll(/ج\s*([٠-٩0-9]+)\s*ص\s*([٠-٩0-9]+)(?:\s*[-–]\s*([٠-٩0-9]+))?/g)) {
    const from = Number(toAscii(m[2]));
    const to = m[3] ? Number(toAscii(m[3])) : from;
    pages.push({ volume: Number(toAscii(m[1])), from, to });
  }
  // «ص٦٠٧، ٦١٨»: أرقام تالية لنفس الصيغة تُقرأ صفحاتٍ لا تُهمَل.
  for (const m of text.matchAll(/ص\s*([٠-٩0-9]+)((?:\s*[،,]\s*[٠-٩0-9]+)+)?/g)) {
    const extra = (m[2] ?? "").match(/[٠-٩0-9]+/g) ?? [];
    for (const value of extra) {
      const page = Number(toAscii(value));
      if (!pages.some((ref) => ref.from === page && ref.to === page)) {
        pages.push({ volume: pages.length ? pages[pages.length - 1].volume : null, from: page, to: page });
      }
    }
  }
  for (const m of text.matchAll(/(?:^|،|\s)ص\s*([٠-٩0-9]+)(?:\s*[-–]\s*([٠-٩0-9]+))?/g)) {
    const from = Number(toAscii(m[1]));
    const to = m[2] ? Number(toAscii(m[2])) : from;
    if (pages.some((p) => p.from === from && p.to === to)) continue;
    pages.push({ volume: null, from, to });
  }
  // «حديث كعب بن مالك ٤٤١٨»: الرقم قد يأتي بعد اسمٍ أو لقب، لا بعد «حديث» مباشرة.
  const hadith = [...text.matchAll(/حديث[^٠-٩0-9]{0,40}?([٠-٩0-9]+)/g)].map((m) => Number(toAscii(m[1])));
  return { work, workCandidates, pages, hadith };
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

function loadSources(sourcesDir, slug, siblingSlugs = []) {
  let files = [];
  try {
    files = walk(sourcesDir, false);
  } catch {
    return [];
  }
  // نفس قاعدة فاحص الاقتباس: ملفات باسم المدخل تحدّ نطاقه؛ ومجلد فيه ملفات بأسماء مداخل أخرى
  // ولا ملف باسم هذا المدخل يعني أن المدخل خارج نطاقه، لا أنه مشترك. والمجلد الذي لا يحمل أي
  // ملف باسم مدخل (كما في العلماء، وملفّاتهم بأسماء الأعمال) نطاقه مشترك، فيُقرأ كل ما فيه.
  const own = files.filter((file) => basename(file).startsWith(`${slug}-`));
  const dirIsScoped = files.some((file) => siblingSlugs.some((name) => basename(file).startsWith(`${name}-`)));
  files = own.length > 0 ? own : dirIsScoped ? [] : files;
  return files.map((file) => {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    return {
      file: relative(ROOT, file),
      work: normalise(parsed.work ?? ""),
      volume: parsed.volume === undefined || parsed.volume === "" ? null : Number(toAscii(parsed.volume)),
      hadiths: (parsed.hadiths ?? []).map((entryHadith) => ({ number: entryHadith.number, page: entryHadith.page })),
      pages: (parsed.pages ?? []).map((page) => ({ page: Number(toAscii(page.page)), text: normalise(page.text) })),
    };
  });
}

/** أسماء الأعلام كما تُكتب في المتن، وأسماء الأعمال كما تُخزَّن. */
const WORK_ALIASES = new Map([
  ["ابن هشام", "السيرة النبوية"],
  ["السيرة النبوية لابن هشام", "السيرة النبوية"],
  ["ابن كثير", "البداية والنهاية"],
  ["البخاري", "صحيح البخاري"],
  ["مسلم", "صحيح مسلم"],
  ["ابن حجر", "الإصابة في تمييز الصحابة"],
  ["الذهبي", "سير أعلام النبلاء"],
  ["الطبري", "تاريخ الطبري"],
]);

function workMatches(source, citationWork) {
  const raw = normalise(citationWork);
  const wanted = WORK_ALIASES.get(citationWork.trim()) ? normalise(WORK_ALIASES.get(citationWork.trim())) : raw;
  if (!wanted) return false;
  if (source.work === wanted) return true;
  if (source.work.includes(wanted) || wanted.includes(source.work)) return true;
  const first = wanted.split(" ")[0];
  return first.length > 2 && source.work.split(" ")[0] === first;
}


/**
 * المداخل التي لا مقطع مخزّن لها — دَين مُعلَن لا استثناء.
 *
 * كان الفحص يتخطاها بصمت، فتمرّ إحالاتها بلا فحص. صارت فشلًا، والقائمة تسمّي الدَين القائم فقط
 * ليُعرف الجديد من القديم؛ ولا تبيّض شيئًا، فالتشغيل يبقى فاشلًا حتى يُخزَّن آخر مقطع.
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

export function inspectEntryCitations(file, siblingSlugs = []) {
  const entry = JSON.parse(readFileSync(file, "utf8"));
  const dir = join(file, "..");
  const slug = String(entry.slug ?? basename(file, ".json"));
  const sources = loadSources(join(dir, "sources"), slug, siblingSlugs);
  if (sources.length === 0) {
    const relativeFile = relative(ROOT, file).split(/[\\/]/).join("/");
    const known = NO_RANGE_DEBT.has(relativeFile);
    return {
      file: relativeFile,
      checked: 0,
      hadithOnly: 0,
      skipped: true,
      noRange: true,
      failures: [
        known
          ? "لا مقطع مخزّن تحت sources/ — لا شيء يفحص إحالات هذا المدخل (دَين مُعلَن، يُشطب بتخزين مقطعه)"
          : "لا مقطع مخزّن تحت sources/ وليس في دَين ٢٠٢٦-١٢-٣٠ — مدخل بلا نطاق مخزّن، وهذا خطأ جديد",
      ],
    };
  }

  const bodies = [
    ...(entry.stations ?? []).map((station) => ({ where: `station ${station.order}`, body: station.body })),
    ...(entry.weak_reports ?? []).map((item, index) => ({ where: `weak ${index + 1}`, body: item.report })),
  ];

  const failures = [];
  const unregistered = [];
  let unlocated = 0;
  let checked = 0;
  let hadithOnly = 0;

  for (const { where, body } of bodies) {
    for (const { quote, citation } of citationsIn(body)) {
      const parsed = parseCitation(citation);
      // إحالة قرآنية ليست إحالة إلى مصدر مخزّن: تُترك لفحص الآيات.
      if (parsed.pages.length === 0 && parsed.hadith.length === 0 && /:/.test(citation)) continue;
      let sourceSet = [];
      for (const candidate of parsed.workCandidates) {
        sourceSet = sources.filter((source) => workMatches(source, candidate));
        if (sourceSet.length) {
          parsed.work = candidate;
          break;
        }
      }
      if (sourceSet.length === 0 && parsed.workCandidates.length === 0) {
        // إحالة بصفحةٍ بلا اسم عمل: يُحمل على العمل الوحيد المخزّن للمدخل.
        const works = [...new Set(sources.map((source) => source.work))];
        if (works.length === 1) {
          sourceSet = sources;
          parsed.work = works[0];
        }
      }
      if (sourceSet.length === 0) {
        failures.push(`${where}: إحالة إلى عمل غير مخزّن: «${citation}»`);
        continue;
      }
      const needles = quoteSegments(quote).map((part) => normalise(part));
      const needle = needles[0] ?? normalise(quote);
      const containsAll = (text) => needles.every((part) => holdsQuote(text, part));
      if (parsed.pages.length === 0) {
        // إحالة برقم حديث: يُقرأ رقم الحديث من خريطة الملف المخزّن (hadiths)، فتُفحص صفحته.
        const registered = [];
        for (const source of sourceSet) {
          for (const entryHadith of source.hadiths ?? []) {
            const number = Number(toAscii(entryHadith.number));
            if (!parsed.hadith.includes(number)) continue;
            for (const page of source.pages) {
              if (Number(toAscii(page.page)) === Number(toAscii(entryHadith.page))) registered.push({ source, page, number });
            }
          }
        }
        if (registered.length === 0) {
          if (parsed.hadith.length === 0) {
            // إحالة إلى عمل بلا صفحة ولا رقم: تُفحص في العمل كلّه، وتُعدّ فئةً قائمة بذاتها.
            unlocated += 1;
            const anywhere = sourceSet.some((source) => source.pages.some((page) => containsAll(page.text)));
            if (!anywhere) failures.push(`${where}: اقتباس بإحالة بلا صفحة ولا رقم حديث لم يُوجد في العمل المخزّن: ${quote.slice(0, 40)}`);
            continue;
          }
          hadithOnly += 1;
          const anywhere = sourceSet.some((source) => source.pages.some((page) => containsAll(page.text)));
          if (!anywhere) failures.push(`${where}: اقتباس بإحالة رقم حديث لم يُوجد في العمل المخزّن: ${quote.slice(0, 50)}`);
          else unregistered.push(`${where}: حديث ${parsed.hadith.join("/")} غير مسجَّل في خريطة المصدر — ${quote.slice(0, 40)}`);
          continue;
        }
        checked += 1;
        if (registered.some(({ page }) => containsAll(page.text))) continue;
        const elsewhere = [];
        for (const source of sourceSet) {
          for (const page of source.pages) {
            if (!containsAll(page.text)) continue;
            if (!registered.some(({ page: p }) => p.page === page.page)) elsewhere.push(page.page);
          }
        }
        const cited = registered.map(({ page }) => page.page).join("/");
        if (elsewhere.length) failures.push(`${where}: الاقتباس موجود في ص${elsewhere.join("/")} لا في ص${cited} (حديث ${registered[0].number}) — ${quote.slice(0, 40)}`);
        else failures.push(`${where}: لم يُوجد في صفحة حديث ${registered[0].number} (ص${cited}) — ${quote.slice(0, 40)}`);
        continue;
      }
      checked += 1;
      const named = [];
      for (const source of sourceSet) {
        for (const page of source.pages) {
          const inRange = parsed.pages.some(
            (ref) => page.page >= ref.from && page.page <= ref.to && (ref.volume === null || source.volume === null || source.volume === ref.volume),
          );
          if (inRange) named.push({ source, page });
        }
      }
      if (named.length === 0) {
        const refs = parsed.pages
          .map((ref) => `${ref.volume ? `ج${ref.volume} ` : ""}ص${ref.from}${ref.to !== ref.from ? `-${ref.to}` : ""}`)
          .join("، ");
        failures.push(`${where}: الصفحة المُحالة غير مخزّنة (${refs}) للعمل «${parsed.work}» — ${quote.slice(0, 40)}`);
        continue;
      }
      if (named.some(({ page }) => containsAll(page.text))) continue;
      const elsewhere = [];
      for (const source of sourceSet) {
        for (const page of source.pages) {
          if (!containsAll(page.text)) continue;
          const alreadyNamed = named.some(({ source: s, page: p }) => s.file === source.file && p.page === page.page);
          if (!alreadyNamed) elsewhere.push(page.page);
        }
      }
      const cited = named.map(({ page }) => page.page).join("/");
      if (elsewhere.length) {
        failures.push(`${where}: الاقتباس موجود في ص${elsewhere.join("/")} لا في ص${cited} المُحالة — ${quote.slice(0, 40)}`);
      } else {
        failures.push(`${where}: لم يُوجد في الصفحة المُحالة ص${cited} — ${quote.slice(0, 40)}`);
      }
    }
  }

  const relativeFile = relative(ROOT, file).split(/[\\/]/).join("/");
  const allowedUnlocated = UNLOCATED_BASELINE.get(relativeFile) ?? 0;
  if (unlocated > allowedUnlocated) {
    failures.push(
      `${relativeFile}: ${unlocated} إحالة بلا صفحة ولا رقم حديث، والمسموح ${allowedUnlocated} ` +
        `(خط الأساس 2026-12-29) — الإحالة الجديدة يجب أن تسمّي صفحتها أو رقم حديثها`,
    );
  }
  return { file: relativeFile, checked, hadithOnly, unlocated, unregistered, failures, skipped: false };
}

/**
 * خط الأساس لفئة «إحالة بلا صفحة ولا رقم حديث»، بتاريخ 2026-12-29: صفر.
 *
 * كان خمس إحالات في أربعة مداخل، وكلها أُعطيت موضعًا في الرقعة 0069، فلم يبقَ دَين يُسمح به.
 * من هنا فصاعدًا: أي اقتباس بإحالة لا تسمّي صفحة ولا رقم حديث يُفشل مدخله. القائمة تُبقى فارغة
 * عن قصد بدل حذف الفحص، فإضافة مدخل إليها قرار ظاهر يحتاج سببًا مكتوبًا، لا صمتًا.
 */
const UNLOCATED_BASELINE = new Map([
]);

const files = walk(BASE, true)
  .filter((file) => !file.split(/[\\/]/).includes("sources"))
  // ملفات البيانات ليست مداخل: خريطة أرقام الحديث تحمل .json ولا محطات فيها، فعدّها مدخلًا بلا
  // نطاق مخزّن يعلن فشلًا كاذبًا. نفس القاعدة في فاحص الاقتباس والمدقق: المدخل ما له محطات.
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
    /* المدقق الآخر يعلن المدخل غير الصالح */
  }
  if (!slugsByDir.has(dir)) slugsByDir.set(dir, []);
  slugsByDir.get(dir).push(slug);
}
const results = files.map((file) => inspectEntryCitations(file, slugsByDir.get(join(file, "..")) ?? []));
const failing = results.filter((result) => result.failures.length > 0);

if (asJson) {
  console.log(JSON.stringify({ entries: results.length, failing: failing.length, results }, null, 2));
} else {
  for (const result of results) {
    if (!result.failures.length) continue;
    console.log(`FAIL ${result.file} — ${result.checked} إحالة بصفحة، ${result.hadithOnly} برقم حديث`);
    for (const failure of result.failures) console.log(`     ${failure}`);
    for (const note of result.unregistered ?? []) console.log(`     ملاحظة ${note}`);
  }
  const checked = results.reduce((sum, result) => sum + (result.checked ?? 0), 0);
  const hadithOnly = results.reduce((sum, result) => sum + (result.hadithOnly ?? 0), 0);
  const unregistered = results.reduce((sum, result) => sum + ((result.unregistered ?? []).length), 0);
  const unlocated = results.reduce((sum, result) => sum + (result.unlocated ?? 0), 0);
  const noRange = results.filter((result) => result.noRange).length;
  const unknownRange = results.filter((result) => result.noRange && !NO_RANGE_DEBT.has(result.file)).length;
  console.log(`corpus citations: ${checked} إحالة بصفحة مخزّنة مرتبطة باقتباس · ${hadithOnly} برقم حديث بلا خريطة · ${unregistered} غير مسجَّل · ${unlocated} بلا صفحة ولا رقم · ${noRange} بلا نطاق مخزّن (${noRange - unknownRange} دَين معروف، ${unknownRange} جديد) · ${failing.length} مدخلًا فاشلًا`);
}
process.exit(failing.length ? 1 : 0);

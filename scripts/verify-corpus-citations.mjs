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
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[^\u0621-\u064A0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** الاقتباسات مع القوس الذي يحمل الإحالة بعدها. */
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

function loadSources(sourcesDir, slug) {
  let files = [];
  try {
    files = walk(sourcesDir, false).filter((file) => basename(file).startsWith(`${slug}-`));
  } catch {
    return [];
  }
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

export function inspectEntryCitations(file, siblingSlugs = []) {
  const entry = JSON.parse(readFileSync(file, "utf8"));
  const dir = join(file, "..");
  const slug = String(entry.slug ?? basename(file, ".json"));
  const sources = loadSources(join(dir, "sources"), slug);
  if (sources.length === 0) return { file: relative(ROOT, file), checked: 0, hadithOnly: 0, failures: [], skipped: true };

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
      const needle = normalise(quote);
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
            const anywhere = sourceSet.some((source) => source.pages.some((page) => page.text.includes(needle)));
            if (!anywhere) failures.push(`${where}: اقتباس بإحالة بلا صفحة ولا رقم حديث لم يُوجد في العمل المخزّن: ${quote.slice(0, 40)}`);
            continue;
          }
          hadithOnly += 1;
          const anywhere = sourceSet.some((source) => source.pages.some((page) => page.text.includes(needle)));
          if (!anywhere) failures.push(`${where}: اقتباس بإحالة رقم حديث لم يُوجد في العمل المخزّن: ${quote.slice(0, 50)}`);
          else unregistered.push(`${where}: حديث ${parsed.hadith.join("/")} غير مسجَّل في خريطة المصدر — ${quote.slice(0, 40)}`);
          continue;
        }
        checked += 1;
        if (registered.some(({ page }) => page.text.includes(needle))) continue;
        const elsewhere = [];
        for (const source of sourceSet) {
          for (const page of source.pages) {
            if (!page.text.includes(needle)) continue;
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
      if (named.some(({ page }) => page.text.includes(needle))) continue;
      const elsewhere = [];
      for (const source of sourceSet) {
        for (const page of source.pages) {
          if (!page.text.includes(needle)) continue;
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
 * خط الأساس لفئة «إحالة بلا صفحة ولا رقم حديث»، بتاريخ 2026-12-29: خمس إحالات في أربعة مداخل.
 *
 * هذه الإحالات قائمة قبل الفحص، فإفشالها اليوم يُحمّر مداخل لا يحرّرها أحد الآن. لكن الفحص
 * لا يمرّرها صامتًا: كل مدخل مسموح له بعدده المسجَّل هنا فقط، وأي إحالة جديدة بلا موضع تُفشل
 * المدخل، وأي مدخل خارج هذه القائمة يُشترط أن يكون صفرًا. حين يُعاد تحرير مدخل، يُخفَّض رقمه
 * أو يُحذف من القائمة، فالعدد ينقص ولا يزيد.
 *
 * العدد الحالي: 5 إحالات في 4 مداخل. التاريخ أعلاه هو تاريخ قياسه، لا تاريخ آخر مراجعة.
 */
const UNLOCATED_BASELINE = new Map([
  ["content/narrative-corpus/seerah/before-the-call.json", 1],
  ["content/narrative-corpus/seerah/khandaq.json", 2],
  ["content/narrative-corpus/seerah/persecution.json", 1],
  ["content/narrative-corpus/seerah/secret-call.json", 1],
]);

const files = walk(BASE, true).filter((file) => !file.split(/[\\/]/).includes("sources"));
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
    if (result.skipped) continue;
    if (!result.failures.length) continue;
    console.log(`FAIL ${result.file} — ${result.checked} إحالة بصفحة، ${result.hadithOnly} برقم حديث`);
    for (const failure of result.failures) console.log(`     ${failure}`);
    for (const note of result.unregistered ?? []) console.log(`     ملاحظة ${note}`);
  }
  const checked = results.reduce((sum, result) => sum + (result.checked ?? 0), 0);
  const hadithOnly = results.reduce((sum, result) => sum + (result.hadithOnly ?? 0), 0);
  const unregistered = results.reduce((sum, result) => sum + ((result.unregistered ?? []).length), 0);
  const unlocated = results.reduce((sum, result) => sum + (result.unlocated ?? 0), 0);
  console.log(`corpus citations: ${checked} إحالة بصفحة مخزّنة · ${hadithOnly} برقم حديث بلا خريطة · ${unregistered} غير مسجَّل · ${unlocated} بلا صفحة ولا رقم · ${failing.length} مدخلًا فاشلًا`);
}
process.exit(failing.length ? 1 : 0);

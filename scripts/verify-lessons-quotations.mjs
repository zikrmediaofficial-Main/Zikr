#!/usr/bin/env node
/**
 * حرس محطات الدروس: قاعدتان لا تُقاسان بنوع المحطة كما يظهر في العنوان، بل بما تحمله المحطة.
 *
 * القاعدة الأولى: محطة الدروس تحمل قراءةً تحريرية لا إحالة، فلا تُثبت ألفاظًا بين «» أصلًا؛ والآية
 * تُكتب ﴿…﴾ [سورة: آية]، فالعلامات نفسها هي الإحالة. وتُفحص المحطة بمتنها العربي وبمتنها الإنجليزي
 * معًا: القوس في الإنجليزية دعوى نقلٍ كما هو في العربية، بل أشدّ لأن العبارة العربية تقع داخل نصٍّ
 * إنجليزي فيقرأها القارئ اقتباسًا.
 *
 * والقاعدة الثانية: محطةٌ تحمل اقتباسًا تحمل إحالةً في متنها نفسه. هذه خاصية لا تسأل عن اسم المحطة
 * ولا عن طول الاقتباس، وهي التي كشفت عيبًا حقيقيًّا بعد أن كان الحكم المقيَّد بنوع المحطة قد مرّ
 * على كل محطةٍ نظر إليها: محطةٌ عنوانها «الدروس» ونوعها في البيانات شيء آخر.
 *
 * ولا سقفَ طول: النمط «([^»]{4,})» في فاحص الاقتباس يتخطى ما دون أربعة أحرف، فمحطةُ دروسٍ تقتبس
 * «نعم» تمرّ منه. هنا لا يُتخطّى شيء.
 *
 * الاستعمال: node scripts/verify-lessons-quotations.mjs [--dir content/narrative-corpus] [--json]
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const argDir = process.argv.indexOf("--dir");
const BASE = argDir > -1 ? join(ROOT, process.argv[argDir + 1]) : join(ROOT, "content", "narrative-corpus");
const asJson = process.argv.includes("--json");

/** أنواع المحطات التي هي «دروس» في البيانات. */
export const LESSON_TYPES = new Set(["lessons"]);

/** كل «» في النص، بأي طول. */
export function spansIn(text) {
  const out = [];
  for (const match of String(text ?? "").matchAll(/«([^»]*)»/g)) out.push(match[1]);
  return out;
}

export function isLessonsStation(station) {
  return LESSON_TYPES.has(String(station?.section_type ?? station?.event_type ?? ""));
}

/** هل في المتن إحالة: صفحة، أو جزء وصفحة، أو رقم حديث، أو رقم بين قوسين؟ */
export function hasReference(body) {
  return /(ص\s*[٠-٩0-9]|ج\s*[٠-٩0-9]|حديث|،\s*[٠-٩0-9]{3,}|\(\s*[^)]*[٠-٩0-9]{2,})/.test(String(body ?? ""));
}

/**
 * يفحص مدخلًا واحدًا ويعيد ما وجده.
 * @returns {{lessonsStations:number, lessonsSpans:number, spanStations:number, unreferenced:number, failures:string[]}}
 */
export function inspectEntry(entry, file = "") {
  const failures = [];
  let lessonsStations = 0;
  let lessonsSpans = 0;
  let spanStations = 0;
  let unreferenced = 0;
  for (const station of entry?.stations ?? []) {
    const where = `${file} · محطة ${station.order ?? "?"} (${station.title ?? ""})`;
    const body = station.body ?? "";
    const bodyEn = station.body_en ?? "";
    const arabicSpans = spansIn(body);
    const englishSpans = spansIn(bodyEn);
    if (isLessonsStation(station)) {
      lessonsStations += 1;
      lessonsSpans += arabicSpans.length + englishSpans.length;
      for (const span of arabicSpans) failures.push(`${where}: محطة دروس تحمل قوس اقتباس في المتن العربي: ${span.slice(0, 60)}`);
      for (const span of englishSpans) failures.push(`${where}: محطة دروس تحمل قوس اقتباس في المتن الإنجليزي: ${span.slice(0, 60)}`);
    }
    if (arabicSpans.length + englishSpans.length > 0) {
      spanStations += 1;
      if (!hasReference(body)) {
        unreferenced += 1;
        const first = (arabicSpans[0] ?? englishSpans[0] ?? "").slice(0, 60);
        failures.push(`${where}: محطة تحمل اقتباسًا ولا إحالة في متنها: ${first}`);
      }
    }
  }
  return { lessonsStations, lessonsSpans, spanStations, unreferenced, failures };
}

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === "sources") continue;
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) out.push(...walk(path));
    else if (name.endsWith(".json")) out.push(path);
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // ملفات البيانات ليست مداخل: الخريطة وغيرها تحمل .json ولا محطات فيها، فعدّها مدخلًا يجعل
  // الفحص يعلن عددًا لا يطابق ما قرأه. الفحص الذي يكذب قليلًا في عدده فحصٌ لا يُوثق به.
  const files = walk(BASE).filter((file) => {
    try {
      return Array.isArray(JSON.parse(readFileSync(file, "utf8"))?.stations);
    } catch {
      return false;
    }
  });
  const results = files.map((file) => ({ file: relative(ROOT, file), ...inspectEntry(JSON.parse(readFileSync(file, "utf8")), relative(ROOT, file)) }));
  const failing = results.filter((result) => result.failures.length > 0);
  if (asJson) {
    console.log(JSON.stringify({ entries: results.length, failing: failing.length, results }, null, 2));
  } else {
    for (const result of failing) {
      for (const failure of result.failures) console.log(`FAIL ${failure}`);
    }
    const sum = (key) => results.reduce((total, result) => total + result[key], 0);
    console.log(
      `lessons guard: ${results.length} entries · ${sum("lessonsStations")} lessons stations · ` +
        `${sum("lessonsSpans")} quoted spans in lessons stations (0 allowed) · ` +
        `${sum("spanStations")} stations carrying a span, ${sum("unreferenced")} without a reference in their own body · ` +
        `${failing.length} failing`,
    );
  }
  process.exit(failing.length ? 1 : 0);
}

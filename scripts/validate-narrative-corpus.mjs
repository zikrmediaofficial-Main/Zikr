#!/usr/bin/env node
/**
 * فحص المتن السردي: اللهجة، والاتساق، والإحالات.
 *
 * `content/narrative-corpus/STANDARD.md` §7 يسمّي هذا الفحص، ولم يكن في المستودع. الغرض منه ليس
 * الحكم على المضمون بل الإجابة عن سؤال واحد: هل يمكن لمحرر أن يعمل في هذا المتن دون أن يُدخل لهجة
 * رابعة بغير أن يدري؟
 *
 * المتن اليوم أربع لهجات، وهذا ما يقيسه السكربت:
 *   prophets   kind=prophet,   name,    stations[] مبنيّة على section_type
 *   battles    kind=battle,    title,   stations[] مبنيّة على section_type
 *   companions kind=companion, name,    stations[] مبنيّة على event_type
 *   seerah     بلا kind,       بلا اسم, stations[] مبنيّة على section_type
 *
 * المدخل المختلط (يحمل علامتين من لهجتين) **ملاحظة تُطبع، وليست فشلًا**. الذي يُفشل هو ما هو خطأ
 * بالضرورة: مصدر غير موجود أصلًا، أو مصدر بلا رابط أو موضع، أو إحالة إلى عمل غير مذكور في `sources`،
 * أو حقل أساسي ناقص. الفقرة بلا إحالة تُعدّ وتُطبع، ولا تُملأ.
 *
 * لا شبكة، ولا قراءة إلا من `content/narrative-corpus`.
 *
 * Usage: node scripts/validate-narrative-corpus.mjs [--dir DIR] [--json]
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const DEFAULT_DIR = join(ROOT, "content", "narrative-corpus");

/** إحالة بين قوسين، فيها موضع: «ص١٢»، «ج١ ص٢٢٢»، أو رقم حديث. */
const CITATION = /\(([^()]{2,160})\)/g;
const LOCATOR = /(?:ص\s*[٠-٩0-9]|ج\s*[٠-٩0-9]|حديث\s*[٠-٩0-9]|[٠-٩0-9]+\s*[/:]\s*[٠-٩0-9]+)/;

/** أعمال STANDARD.md §1: ما ليس فيها لا يُقبل مصدرًا للسرد. */
export const ACCEPTED_WORKS = [
  "السيرة النبوية لابن هشام",
  "ابن هشام",
  "تاريخ الطبري",
  "الطبري",
  "البداية والنهاية",
  "ابن كثير",
  "قصص الأنبياء",
  "صحيح البخاري",
  "البخاري",
  "صحيح مسلم",
  "مسلم",
  "الطبقات الكبرى",
  "ابن سعد",
  "الإصابة",
  "ابن حجر",
  "أسد الغابة",
  "ابن الأثير",
  "الروض الأنف",
  "السهيلي",
  "سير أعلام النبلاء",
  "الذهبي",
  "تذكرة الحفاظ",
  "الدرر الكامنة في أعيان المائة الثامنة",
  "الدرر الكامنة",
  "تفسير ابن كثير",
  "تفسير القرآن العظيم",
  "جامع البيان",
];

/** كتب التفسير: مقبولة لقسم القصص وحده، لأن مصدر القصة القرآنية تفسيرها (STANDARD §1). */
export const STORY_ONLY_WORKS = ["تفسير ابن كثير", "تفسير القرآن العظيم", "جامع البيان"];

export const TAKHRIJ_WORKS = ["مسند أحمد", "سنن أبي داود", "سنن الترمذي", "سنن النسائي", "سنن ابن ماجه", "الموطأ"];

// بعد التطبيع: حاوية واحدة `stations`، ومفتاح نوع واحد للمحطة. وتُفرَّق اللهجات بمفتاح المحطة
// وبحقل الاسم: الأنبياء والصحابة لهم `name` (والأنبياء محطاتهم section_type والصحابة event_type)،
// والغزوات `title`، والسيرة لا اسم لها. والـ kind يرجّح عند وجوده.
const DIALECTS = {
  prophets: { nameKey: "name", stationKey: "section_type", kind: "prophet" },
  battles: { nameKey: "title", stationKey: "section_type", kind: "battle" },
  companions: { nameKey: "name", stationKey: "event_type", kind: "companion" },
  scholars: { nameKey: "name", stationKey: "event_type", kind: "scholar" },
  stories: { nameKey: "title", stationKey: "section_type", kind: "story" },
  seerah: { nameKey: null, stationKey: "section_type", kind: "seerah" },
};

/** مفاتيح اللهجات القديمة: وجودها يعني مدخلًا لم يُطبَّع بعد، وهو ملاحظة لا فشل. */
// `event_type` ليس منها: هو مفتاح محطات الصحابة في content/narrative-corpus/companions/SCHEMA.md.
const LEGACY_MARKERS = ["sections", "key"];

function paragraphs(text) {
  return String(text ?? "")
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** العلامات التي يحملها المدخل، مهما كانت لهجته. */
export function dialectMarkers(entry) {
  const markers = new Set();
  if (Array.isArray(entry?.stations)) markers.add("stations");
  if (Array.isArray(entry?.sections)) markers.add("sections");
  const stations = Array.isArray(entry?.stations) ? entry.stations : Array.isArray(entry?.sections) ? entry.sections : [];
  for (const station of stations) {
    if (station && typeof station === "object") {
      if ("section_type" in station) markers.add("section_type");
      if ("event_type" in station) markers.add("event_type");
      if ("key" in station) markers.add("key");
    }
  }
  if (typeof entry?.name === "string" && entry.name.trim()) markers.add("name");
  if (typeof entry?.title === "string" && entry.title.trim()) markers.add("title");
  if (typeof entry?.kind === "string" && entry.kind.trim()) markers.add(`kind:${entry.kind}`);
  return [...markers].sort();
}

/** اللهجة التي تنتمي إليها العلامات، أو null إن كانت مختلطة أو غير معروفة. */
export function dialectOf(markers) {
  // الاختلاط أولًا: مدخل يحمل حاويتين (stations وsections) أو مفتاحي نوع معًا ليس لهجة واحدة،
  // حتى لو طابق أحد الشكلين. الطبع لا الفشل، لكن يجب أن يُسمّى.
  if (LEGACY_MARKERS.some((marker) => markers.includes(marker))) return null;
  if (!markers.includes("stations")) return null;

  // مفتاح نوع واحد للمحطة: اجتماع section_type وevent_type اختلاط، وغيابهما مدخل غير مطبَّع.
  const hasSectionType = markers.includes("section_type");
  const hasEventType = markers.includes("event_type");
  if (hasSectionType === hasEventType) return null;
  const stationKey = hasSectionType ? "section_type" : "event_type";
  const declaredKind = markers.find((marker) => marker.startsWith("kind:"))?.slice("kind:".length);

  const matches = [];
  for (const [name, shape] of Object.entries(DIALECTS)) {
    if (shape.stationKey !== stationKey) continue;
    if (declaredKind && shape.kind !== declaredKind) continue;
    const nameOk = shape.nameKey ? markers.includes(shape.nameKey) : !markers.includes("name") && !markers.includes("title");
    if (nameOk) matches.push(name);
  }
  return matches.length === 1 ? matches[0] : null;
}

/**
 * فحص مدخل واحد. يعيد { failures, findings, citations, paragraphs }:
 * failures تُفشل التشغيل، findings تُطبع فقط.
 */
export function inspectEntry(entry, label = "entry") {
  const failures = [];
  const findings = [];
  const fail = (message) => failures.push(`${label}: ${message}`);

  if (!entry || typeof entry !== "object") return { failures: [`${label}: ليس كائنًا`], findings: [], citations: 0, paragraphs: 0 };

  if (typeof entry.slug !== "string" || !entry.slug.trim()) fail("الحقل «slug» مفقود");
  const hasName = typeof entry.name === "string" && entry.name.trim();
  const hasTitle = typeof entry.title === "string" && entry.title.trim();
  // لهجة السيرة لا تحمل اسمًا ولا عنوانًا: عنوانها في أول قسم من أقسامها. غيابهما فيها ملاحظة،
  // وفي غيرها خطأ، لأن صفحة المرحلة تحتاج عنوانًا.
  if (!hasName && !hasTitle && entry.kind !== "seerah") {
    fail("لا اسم ولا عنوان للمدخل («name» أو «title»)");
  }
  const stations = Array.isArray(entry.stations) ? entry.stations : Array.isArray(entry.sections) ? entry.sections : null;
  if (!stations || stations.length === 0) fail("لا أقسام: «stations» أو «sections»");

  const sources = Array.isArray(entry.sources) ? entry.sources : [];
  if (sources.length === 0) fail("لا مصدر واحد: كل مدخل يحتاج «sources»");
  sources.forEach((source, index) => {
    if (!source || typeof source !== "object") {
      fail(`المصدر ${index + 1}: ليس كائنًا`);
      return;
    }
    if (typeof source.url !== "string" || !source.url.trim()) fail(`المصدر ${index + 1}: بلا رابط`);
    if (typeof source.locator !== "string" || !source.locator.trim()) fail(`المصدر ${index + 1}: بلا موضع`);
    const work = String(source.work ?? "");
    const accepted = [...ACCEPTED_WORKS, ...TAKHRIJ_WORKS].some((candidate) => work.includes(candidate));
    if (!accepted) findings.push(`${label}: المصدر «${work}» ليس من الأعمال المذكورة في المعيار §1`);
  });

  // كتب التفسير لا تُقبل مصدرًا للسيرة ولا للغزوات ولا للصحابة: بابها القصص وحده.
  if (entry.kind !== "story") {
    for (const source of sources) {
      const work = String(source?.work ?? "");
      const tafsir = STORY_ONLY_WORKS.find((candidate) => work.includes(candidate));
      if (tafsir) fail(`المصدر «${work}» مقبول في القصص وحده، وهذا المدخل kind=${entry.kind ?? "seerah"}`);
    }
  }

  const named = sources.map((source) => String(source?.work ?? ""));
  let citations = 0;
  let paragraphsTotal = 0;
  for (const station of stations ?? []) {
    const body = String(station?.body ?? "");
    for (const paragraph of paragraphs(body)) {
      paragraphsTotal += 1;
      const found = [...paragraph.matchAll(CITATION)].map((match) => match[1]).filter((inner) => LOCATOR.test(inner));
      if (found.length === 0) continue;
      citations += 1;
      for (const citation of found) {
        const works = ACCEPTED_WORKS.filter((work) => citation.includes(work));
        const takhrij = TAKHRIJ_WORKS.filter((work) => citation.includes(work));
        // الإحالة تُحلّ إذا طابق أحد الأسماء المذكورة فيها مصدرًا. الإحالة الواحدة قد تسمّي العمل
        // واسم مؤلفه («ابن كثير، البداية والنهاية») والمصادر تذكر أحدهما، فلا يصح المطالبة بكل اسم.
        const resolves = (work) => named.some((name) => name.includes(work) || work.includes(name.split("—")[0].trim()));
        const resolved = works.some(resolves) || takhrij.some(resolves);
        if (!resolved && works.length + takhrij.length > 0) {
          fail(`إحالة إلى «${(works[0] ?? takhrij[0])}» وليس في «sources»: «${citation.slice(0, 60)}»`);
        } else if (!resolved) {
          // إحالة بموضع فقط: تُقبل حين يكون للمدخل مصدر واحد، وتُطبع ملاحظة مع أكثر من مصدر.
          if (sources.length > 1) findings.push(`${label}: إحالة بلا اسم عمل مع أكثر من مصدر: «${citation.slice(0, 60)}»`);
        }
      }
    }
  }

  const markers = dialectMarkers(entry);
  const dialect = dialectOf(markers);
  if (!dialect) findings.push(`${label}: لهجة مختلطة أو غير مطبَّعة (${markers.join(", ")})`);
  if (citations === 0) findings.push(`${label}: لا إحالة واحدة في المدخل`);

  return { failures, findings, citations, paragraphs: paragraphsTotal, markers, dialect };
}

export function walkEntries(dir = DEFAULT_DIR) {
  const out = [];
  const visit = (current) => {
    for (const name of readdirSync(current)) {
      const full = join(current, name);
      // sources/ هو نص الصفحات المخزّنة التي كُتب عليها المدخل ويُفحص عليها اقتباسه؛
      // دليلٌ لا مدخلًا، فلا يدخل الفحص.
      if (name === "sources" && statSync(full).isDirectory()) continue;
      if (statSync(full).isDirectory()) visit(full);
      else if (name.endsWith(".json")) {
        // ملفات البيانات ليست مداخل: خريطة أرقام الحديث تحمل .json ولا محطات فيها.
        try {
          if (!Array.isArray(JSON.parse(readFileSync(full, "utf8"))?.stations)) continue;
        } catch {
          /* ملف غير صالح يُعلن نفسه في مكان آخر */
        }
        out.push(full);
      }
    }
  };
  visit(dir);
  return out;
}

export function validateCorpus(dir = DEFAULT_DIR) {
  const failures = [];
  const findings = [];
  const byDialect = {};
  let entries = 0;
  let paragraphs = 0;
  let citedParagraphs = 0;
  let withoutCitation = 0;
  const mixed = [];
  for (const file of walkEntries(dir)) {
    const label = relative(ROOT, file);
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(file, "utf8"));
    } catch (error) {
      failures.push(`${label}: JSON غير صالح (${String(error).slice(0, 80)})`);
      continue;
    }
    entries += 1;
    const result = inspectEntry(parsed, label);
    failures.push(...result.failures);
    findings.push(...result.findings);
    paragraphs += result.paragraphs;
    citedParagraphs += result.citations;
    if (result.citations === 0) withoutCitation += 1;
    if (result.dialect) byDialect[result.dialect] = (byDialect[result.dialect] ?? 0) + 1;
    else mixed.push(`${label} (${result.markers.join(", ")})`);
  }
  return { entries, paragraphs, citedParagraphs, withoutCitation, byDialect, mixed, failures, findings };
}

const invokedDirectly = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (invokedDirectly) {
  const dirFlag = process.argv.indexOf("--dir");
  const dir = dirFlag > -1 ? process.argv[dirFlag + 1] : DEFAULT_DIR;
  const result = validateCorpus(dir);
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    for (const finding of result.findings) console.log(`note   ${finding}`);
    for (const failure of result.failures) console.error(`FAIL   ${failure}`);
    console.log(
      `narrative-corpus: ${result.entries} entries · ` +
        `${Object.entries(result.byDialect).map(([name, count]) => `${name} ${count}`).join(", ") || "none clean"} · ` +
        `mixed ${result.mixed.length} · no citation ${result.withoutCitation} · ` +
        `paragraphs ${result.paragraphs} (${result.citedParagraphs} with a citation) · ` +
        `failures ${result.failures.length}`,
    );
    if (result.mixed.length) console.log(`mixed entries:\n  ${result.mixed.join("\n  ")}`);
  }
  process.exit(result.failures.length ? 1 : 0);
}

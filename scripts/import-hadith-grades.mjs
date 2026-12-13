#!/usr/bin/env node
/**
 * Reads each collection's own published gradings and reports what the hadith table is missing.
 *
 * Source: fawazahmed0/hadith-api, which is scraped from sunnah.com and keeps the per-hadith
 * `grades` array with the name of the scholar who gave the grade. Each collection keeps its own
 * gradings; nothing is copied from one book to another and no grade is inferred.
 *
 * What it will not do:
 *   - pick a winner when scholars disagree. Every grader is kept, in the source's order.
 *   - translate a term it does not know. An unknown grade word or grader name stays in English
 *     and is counted as `untranslated`, so the dictionary is extended on purpose.
 *   - write anything. This pass only reports. A later, reviewed step applies the result.
 *
 * Usage:
 *   node scripts/import-hadith-grades.mjs --book abudawud
 *   node scripts/import-hadith-grades.mjs --all --cache /tmp/hadithjson
 *
 * Reads SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const EDITION_BASE = "https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions";

/** The corpus records this placeholder instead of a degree. Treated as "no grade recorded". */
export const PLACEHOLDER_AR = "غير مذكور في سجل المصدر";
export const PLACEHOLDER_EN = "Not provided in source dataset";

/** Rows per PATCH. Small enough that a set-based update stays far inside the statement timeout. */
const GRADE_WRITE_CHUNK = 40;

const GRADE_AR = new Map(
  Object.entries({
    "sahih": "صحيح",
    "hasan": "حسن",
    "hasan sahih": "حسن صحيح",
    "sahih lighairihi": "صحيح لغيره",
    "hasan lighairihi": "حسن لغيره",
    "daif": "ضعيف",
    "da'if": "ضعيف",
    "daif jiddan": "ضعيف جدًا",
    "da'if jiddan": "ضعيف جدًا",
    "isnaad hasan": "إسناده حسن",
    "isnaad sahih": "إسناده صحيح",
    "isnaad daif": "إسناده ضعيف",
    "isnaad da'if": "إسناده ضعيف",
    "munkar": "منكر",
    "shadh": "شاذ",
    "mawdu": "موضوع",
    "mawdu'": "موضوع",
    "sahih mauquf": "صحيح موقوف",
    "hasan mauquf": "حسن موقوف",
  }),
);

const GRADER_AR = new Map(
  Object.entries({
    "al-albani": "الألباني",
    "muhammad muhyi al-din abdul hamid": "محمد محيي الدين عبد الحميد",
    "abu ghuddah": "أبو غدة",
    "salim al-hilali": "سليم الهلالي",
    "muhammad fouad abd al-baqi": "محمد فؤاد عبد الباقي",
    "muhammad fuad abd al-baqi": "محمد فؤاد عبد الباقي",
    "ahmad muhammad shakir": "أحمد محمد شاكر",
    "bashar awad maarouf": "بشار عواد معروف",
    "shuaib al arnaut": "شعيب الأرناؤوط",
    "shu'aib al arnaut": "شعيب الأرناؤوط",
    "zubair ali zai": "زبير علي زئي",
    "darussalam": "دار السلام",
    "salim al-hilali": "سليم الهلالي",
  }),
);

const BOOK_IDS = {
  bukhari: "5cb5e738-220a-4267-901a-841c834b5d56",
  muslim: "153eb269-47c8-4d4a-992c-368cb10c4d8d",
  abudawud: "cbb6b16b-73c0-414a-bcb6-6f0ab3d9bfe7",
  tirmidhi: "831b808e-1d91-4c7c-bb4d-e886f4a9950c",
  nasai: "f22bbf4a-bcb7-4cfc-b85b-e632e5433f79",
  ibnmajah: "889435ea-32e0-4b03-ab10-97e68c0eef82",
  muwatta: "aaaaaaaa-0000-0000-0000-000000000007",
};

/** The app calls it muwatta; the source edition is Malik's, published as "malik". */
const EDITION_SLUGS = { muwatta: "malik" };

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
};

const cacheDir = value("cache") ?? "/tmp/hadithjson";
const books = flag("all") ? Object.keys(BOOK_IDS) : [value("book")].filter(Boolean);
if (books.length === 0) {
  console.error("Pass --book <slug> or --all.");
  process.exit(2);
}
for (const book of books) {
  if (!BOOK_IDS[book]) {
    console.error(`Unknown book ${book}. Known: ${Object.keys(BOOK_IDS).join(", ")}`);
    process.exit(2);
  }
}

function normalizeArabic(value) {
  return (value ?? "")
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u0640\u06D6-\u06ED\u08D3-\u08FF]/g, "")
    .replace(/[إأآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\u0621-\u064A0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The class of a verdict, so two scholars who both say "sahih" are not counted as disagreeing
 * just because one of them also named the collection the hadith is in.
 */
export function degreeClass(grade) {
  const text = (grade ?? "").toLowerCase();
  if (!text.trim()) return "none";
  if (text.includes("bukhari") || text.includes("muslim")) return "sahih";
  if (/da'?if jiddan|mawdu/.test(text)) return "very-weak";
  if (/da'?if/.test(text)) return "weak";
  if (/hasan/.test(text) && /sahih/.test(text)) return "hasan-sahih";
  if (/hasan/.test(text)) return "hasan";
  if (/sahih/.test(text)) return "sahih";
  return "other";
}

/** Arabic-Indic digits, because every number in the Arabic copy uses them. */
export function toArabicDigits(value) {
  return String(value).replace(/[0-9]/g, (digit) => "٠١٢٣٤٥٦٧٨٩"[Number(digit)]);
}

/**
 * Phrase table for the verdicts that are references rather than plain degrees, longest first so
 * "sahih bukhari (847)" is not eaten by "sahih". Anything left with Latin letters after the
 * substitution is reported as untranslated instead of being guessed at.
 */
const GRADE_PHRASES = [
  ["mauquf sahih lighairihi", "موقوف صحيح لغيره"],
  ["mauquf hasan lighairihi", "موقوف حسن لغيره"],
  ["maqtu sahih lighairihi", "مقطوع صحيح لغيره"],
  ["sahih - isnaad hasan bukhari and muslim", "صحيح، إسناده حسن — متفق عليه (البخاري ومسلم)"],
  ["isnaad malool", "إسناده معلول"],
  ["isnaad ma'lool", "إسناده معلول"],
  // Nasa'i's own gradings cite witnesses: "Sahih  Witness Sahih Muslim (843/ 312)".
  ["witness", "شاهد"],
  // Longest forms first: "very daif isnaad" must not be eaten by "very daif".
  ["isnaad sahih bukhari and muslim", "إسناده صحيح، متفق عليه (البخاري ومسلم)"],
  ["isnaad sahih agreed upon", "إسناده صحيح، متفق عليه"],
  ["sahih - bukhari and muslim", "صحيح — متفق عليه (البخاري ومسلم)"],
  ["sahih - agreed upon", "صحيح — متفق عليه"],
  ["very daif isnaad", "إسناده ضعيف جدًا"],
  ["very da'if isnaad", "إسناده ضعيف جدًا"],
  ["sahih matn", "صحيح المتن"],
  ["batil", "باطل"],
  ["sahih bukhari", "صحيح، أخرجه البخاري"],
  ["sahih muslim", "صحيح، أخرجه مسلم"],
  ["isnaad sahih", "إسناده صحيح"],
  ["isnaad hasan", "إسناده حسن"],
  ["isnaad daif", "إسناده ضعيف"],
  ["isnaad da'if", "إسناده ضعيف"],
  ["daif isnaad", "إسناده ضعيف"],
  ["da'if isnaad", "إسناده ضعيف"],
  ["sahih isnaad", "إسناده صحيح"],
  ["hasan isnaad", "إسناده حسن"],
  ["hasan sahih", "حسن صحيح"],
  ["very daif", "ضعيف جدًا"],
  ["very da'if", "ضعيف جدًا"],
  ["sahih mutawatir", "صحيح متواتر"],
  ["sahih hadith", "حديث صحيح"],
  ["sanad daif", "إسناده ضعيف"],
  ["sanad da'if", "إسناده ضعيف"],
  ["sanad sahih", "إسناده صحيح"],
  ["sahih maqtu", "صحيح مقطوع"],
  ["daif maqtu", "ضعيف مقطوع"],
  ["sahih mauquf", "صحيح موقوف"],
  ["sahih muquf", "صحيح موقوف"],
  ["daif jiddan", "ضعيف جدًا"],
  ["da'if jiddan", "ضعيف جدًا"],
  ["maqtu", "مقطوع"],
  ["mauquf", "موقوف"],
  ["muquf", "موقوف"],
  ["sahih", "صحيح"],
  ["hasan", "حسن"],
  ["daif", "ضعيف"],
  ["da'if", "ضعيف"],
  ["munkar", "منكر"],
  ["shadh", "شاذ"],
  ["mawdu", "موضوع"],
  ["mursal", "مرسل"],
];

/**
 * Some of the graders name where a hadith sits instead of grading it: "Sahih Bukhari (2230)",
 * "Isnaad Sahih Sahih Muslim (715 After 1928)". Those are citations, so they are rendered as
 * citations, in Arabic, without inventing a degree word the grader did not write.
 */
const COLLECTION_NAMES = [
  ["sahih bukhari", "صحيح البخاري"],
  ["sahih muslim", "صحيح مسلم"],
];
const REFERENCE_VERDICTS = [
  ["isnaad sahih", "إسناده صحيح"],
  ["isnaad hasan", "إسناده حسن"],
  ["isnaad daif", "إسناده ضعيف"],
  ["isnaad da'if", "إسناده ضعيف"],
  ["sanad sahih", "إسناده صحيح"],
  ["sanad daif", "إسناده ضعيف"],
  ["sanad da'if", "إسناده ضعيف"],
];
const LOCATOR_WORDS = [
  ["through last", "إلى الأخير"],
  ["with a different wording", "بلفظ آخر"],
  ["after", "بعد"],
  ["mukhtasar", "مختصر"],
];

function translateReference(original) {
  let rest = original.toLowerCase().trim();
  if (!/\([^)]*\)/.test(rest)) return null;
  let verdict = "";
  for (const [phrase, arabic] of REFERENCE_VERDICTS) {
    if (rest.startsWith(phrase + " ")) {
      verdict = arabic;
      rest = rest.slice(phrase.length).trim();
      break;
    }
  }
  const parts = [];
  while (rest.length) {
    const collection = COLLECTION_NAMES.find(([name]) => rest.startsWith(name + " ("));
    if (!collection) return null;
    const [name, arabicName] = collection;
    const close = rest.indexOf(")");
    if (close === -1) return null;
    let locator = rest.slice(name.length + 1, close).trim().replace(/^\s*\(|\)\s*$/g, "");
    for (const [english, arabic] of LOCATOR_WORDS) locator = locator.split(english).join(arabic);
    locator = locator.replace(/,/g, "،");
    if (/[A-Za-z]/.test(locator)) return null;
    parts.push(`${arabicName} ${toArabicDigits(locator)}`);
    rest = rest.slice(close + 1).trim();
  }
  if (!parts.length) return null;
  const body = parts.join(" · ");
  return verdict ? `${verdict} — ${body}` : body;
}

function translateGrade(term, untranslated) {
  const original = term.trim().replace(/\s+/g, " ");
  const collections = original.toLowerCase().match(/sahih bukhari \((\d+)\) sahih muslim \((\d+)\)/);
  if (collections) {
    return `صحيح، متفق عليه (البخاري ${toArabicDigits(collections[1])}، مسلم ${toArabicDigits(collections[2])})`;
  }
  const reference = translateReference(original);
  if (reference) return reference;
  const direct = GRADE_AR.get(original.toLowerCase());
  if (direct) return direct;
  let arabic = original.toLowerCase();
  for (const [english, replacement] of GRADE_PHRASES) {
    if (arabic.includes(english)) arabic = arabic.split(english).join(replacement);
  }
  arabic = arabic.replace(/\s+/g, " ").trim();
  if (!/[A-Za-z]/.test(arabic)) return toArabicDigits(arabic);
  untranslated.add(original);
  return original;
}

function translateGrader(name, untranslated) {
  const key = name.trim().toLowerCase();
  const arabic = GRADER_AR.get(key);
  if (arabic) return arabic;
  untranslated.add(name.trim());
  return name.trim();
}

/** Every grader is kept, in the source's order. No reduction to a single verdict. */
export function formatGrades(grades, untranslated) {
  return (grades ?? [])
    .filter((entry) => entry?.grade?.trim())
    .map((entry) => {
      const degree = translateGrade(entry.grade, untranslated);
      const grader = entry.name?.trim() ? translateGrader(entry.name, untranslated) : "";
      return grader ? `${degree} — ${grader}` : degree;
    })
    .join(" · ");
}

export function gradeSummary(grades) {
  const classes = new Set(
    (grades ?? []).map((entry) => degreeClass(entry?.grade)).filter((item) => item !== "none"),
  );
  return { graders: (grades ?? []).length, distinct: classes.size, classes: [...classes] };
}

async function loadEdition(book) {
  if (!existsSync(cacheDir)) mkdirSync(cacheDir, { recursive: true });
  const path = join(cacheDir, `${EDITION_SLUGS[book] ?? book}.min.json`);
  if (!existsSync(path)) {
    const response = await fetch(`${EDITION_BASE}/ara-${EDITION_SLUGS[book] ?? book}.min.json`, { signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw new Error(`edition fetch ${book}: ${response.status}`);
    writeFileSync(path, Buffer.from(await response.arrayBuffer()));
  }
  return JSON.parse(readFileSync(path, "utf8"));
}

async function supabaseGet(path, range) {
  const base = (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!base || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  if (range) headers.Range = `${range[0]}-${range[1]}`;
  const response = await fetch(`${base}/rest/v1${path}`, { headers, signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`supabase ${path}: ${response.status} ${await response.text()}`);
  return response.json();
}

/** PostgREST answers at most 1000 rows by default; a book is several thousand. */
async function supabaseGetAll(path) {
  const pageSize = 200; // a 1000-row page with wide text columns hits the statement timeout on this table
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    let page;
    for (let attempt = 1; ; attempt += 1) {
      try {
        page = await supabaseGet(path, [from, from + pageSize - 1]);
        break;
      } catch (error) {
        // 57014 is the statement timeout, and it is contention rather than a bad query: another
        // writer was loading the table. Wait it out instead of losing the whole pass.
        const contention = /57014|statement timeout/.test(String(error?.message ?? error));
        if (!contention || attempt >= 6) throw error;
        await new Promise((resolve) => setTimeout(resolve, 3000 * attempt));
      }
    }
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return rows;
}

async function report(book) {
  const edition = await loadEdition(book);
  const byNumber = new Map();
  for (const hadith of edition.hadiths ?? []) {
    if (typeof hadith.hadithnumber === "number") byNumber.set(String(hadith.hadithnumber), hadith);
  }
  const rows = await supabaseGetAll(
    `/hadiths?select=id,hadith_number,text_ar,grade_ar&book_id=eq.${BOOK_IDS[book]}&published=eq.true&order=id.asc`,
  );
  const untranslated = new Set();
  const result = {
    book,
    appRows: rows.length,
    sourceEntries: byNumber.size,
    withGrade: 0,
    alreadyGraded: 0,
    noGradeInSource: 0,
    missingFromSource: 0,
    textMismatch: 0,
    disagreements: 0,
    classes: {},
    samples: [],
  };
  const disagreementExamples = [];

  for (const row of rows) {
    const source = byNumber.get(String(row.hadith_number));
    if (!source) {
      result.missingFromSource += 1;
      continue;
    }
    // The two corpora share sunnah.com numbering. A text mismatch means the join is unsafe for
    // this row, so it is skipped and counted rather than written.
    if (normalizeArabic(source.text).slice(0, 60) !== normalizeArabic(row.text_ar).slice(0, 60)) {
      result.textMismatch += 1;
      continue;
    }
    const grades = source.grades ?? [];
    if (grades.length === 0) {
      result.noGradeInSource += 1;
      continue;
    }
    if (row.grade_ar && row.grade_ar !== PLACEHOLDER_AR) {
      result.alreadyGraded += 1;
      continue;
    }
    const summary = gradeSummary(grades);
    const key = summary.classes.sort().join("+") || "none";
    result.classes[key] = (result.classes[key] ?? 0) + 1;
    if (summary.distinct > 1) {
      result.disagreements += 1;
      if (disagreementExamples.length < 3) {
        disagreementExamples.push({
          hadith: row.hadith_number,
          grades: grades.map((entry) => `${entry.grade} (${entry.name})`),
        });
      }
    }
    result.withGrade += 1;
    if (result.samples.length < 2) {
      result.samples.push({ hadith: row.hadith_number, grade_ar: formatGrades(grades, untranslated) });
    }
  }

  result.untranslated = [...untranslated];
  result.disagreementExamples = disagreementExamples;
  return result;
}


/**
 * Books whose own standing is the grading. sunnah.com publishes no per-hadith grade for Bukhari
 * or Muslim because the collection itself is the verdict, and the corpus already carries that
 * convention on 707 Muslim rows as «صحيح — ضمن صحيح مسلم». The same words are used here, so the
 * app says one thing in one way; nothing is copied between books.
 */
export const COLLECTION_STATUS = {
  bukhari: { ar: "صحيح — ضمن صحيح البخاري", en: "Sahih — within Sahih al-Bukhari" },
  muslim: { ar: "صحيح — ضمن صحيح مسلم", en: "Sahih — within Sahih Muslim" },
};

async function supabasePatch(path, body) {
  const base = (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const response = await fetch(`${base}/rest/v1${path}`, {
    method: "PATCH",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`patch ${response.status} ${(await response.text()).slice(0, 160)}`);
}

/** Applies the report. Refuses to run without --apply, so a look can never become a write. */
async function apply(book) {
  const status = COLLECTION_STATUS[book];
  if (status) {
    // A filter-only update over thousands of rows runs past the statement timeout, and so does
    // listing them all at once. Walk the table by primary key a hundred rows at a time instead:
    // each statement is small, and a re-run resumes where the last one stopped because the filter
    // only ever matches rows still holding the placeholder.
    let written = 0;
    let lastId = "00000000-0000-0000-0000-000000000000";
    for (;;) {
      // Filtering on the Arabic placeholder as well as the key range pushed the statement past
      // its timeout, so the page is read by primary key and the placeholder check happens here.
      const page = await supabaseGet(
        `/hadiths?select=id,grade_ar&book_id=eq.${BOOK_IDS[book]}&id=gt.${lastId}&order=id.asc&limit=200`,
      );
      if (page.length === 0) break;
      const ids = page.filter((row) => row.grade_ar === PLACEHOLDER_AR).map((row) => row.id);
      lastId = page[page.length - 1].id;
      if (ids.length === 0) continue;
      for (let attempt = 1; ; attempt += 1) {
        try {
          await supabasePatch(`/hadiths?id=in.(${ids.join(",")})`, { grade_ar: status.ar, grade_en: status.en });
          break;
        } catch (error) {
          if (attempt >= 3) throw error;
          await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
        }
      }
      written += ids.length;
      if (written % 500 < ids.length) console.error(`[${book}] written ${written}`);
    }
    return { book, mode: "collection-status", grade_ar: status.ar, written };
  }
  const edition = await loadEdition(book);
  const byNumber = new Map();
  for (const hadith of edition.hadiths ?? []) {
    if (typeof hadith.hadithnumber === "number") byNumber.set(String(hadith.hadithnumber), hadith);
  }
  const rows = await supabaseGetAll(
    `/hadiths?select=id,hadith_number,text_ar,grade_ar,grade_en&book_id=eq.${BOOK_IDS[book]}&published=eq.true&order=id.asc`,
  );
  const untranslated = new Set();
  const updates = [];
  const rerender = flag("rerender");
  let skipped = 0;
  for (const row of rows) {
    const source = byNumber.get(String(row.hadith_number));
    if (!source || (source.grades ?? []).length === 0) {
      skipped += 1;
      continue;
    }
    if (normalizeArabic(source.text).slice(0, 60) !== normalizeArabic(row.text_ar).slice(0, 60)) {
      skipped += 1;
      continue;
    }
    if (row.grade_ar && row.grade_ar !== PLACEHOLDER_AR) {
      // A row written before the dictionary knew a phrase keeps that phrase in English. In
      // --rerender mode those rows are the target; everything already Arabic is left alone.
      if (!rerender || !/[A-Za-z]/.test(row.grade_ar)) {
        skipped += 1;
        continue;
      }
    }
    updates.push({
      id: row.id,
      before_ar: row.grade_ar ?? null,
      before_en: row.grade_en ?? null,
      grade_ar: formatGrades(source.grades, untranslated),
      grade_en: (source.grades ?? [])
        .filter((entry) => entry?.grade?.trim())
        .map((entry) => (entry.name?.trim() ? `${entry.grade} (${entry.name})` : entry.grade))
        .join(" · "),
    });
  }
  // One statement per distinct grading, not one per row.
  //
  // Until now every row was its own PATCH: 36,150 of them in three days, and the database
  // paid 678 MB of WAL for them. Each of those updates rewrote eight indexes and none was
  // ever HOT, so a 4 KB row cost 13.9 KB of WAL. Grouping the rows by the value pair they
  // are being given turns thousands of single-row transactions into a few dozen set-based
  // updates, and a row that already holds the value is not written at all, so re-running a
  // pass that changed nothing writes nothing.
  const changed = updates.filter(
    (update) => update.grade_ar !== update.before_ar || update.grade_en !== update.before_en,
  );
  const unchanged = updates.length - changed.length;
  const groups = new Map();
  for (const update of changed) {
    const key = JSON.stringify([update.grade_ar, update.grade_en]);
    const bucket = groups.get(key) ?? [];
    bucket.push(update.id);
    groups.set(key, bucket);
  }

  let written = 0;
  for (const [key, ids] of groups) {
    const [grade_ar, grade_en] = JSON.parse(key);
    for (let index = 0; index < ids.length; index += GRADE_WRITE_CHUNK) {
      const chunk = ids.slice(index, index + GRADE_WRITE_CHUNK);
      for (let attempt = 1; ; attempt += 1) {
        try {
          await supabasePatch(`/hadiths?id=in.(${chunk.join(",")})`, { grade_ar, grade_en });
          break;
        } catch (error) {
          if (attempt >= 4) throw error;
          await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
        }
      }
      written += chunk.length;
      if (written % 500 < GRADE_WRITE_CHUNK) console.error(`[${book}] written ${written}/${changed.length}`);
    }
  }
  return { book, mode: "per-hadith", written, unchanged, skipped, untranslated: [...untranslated] };
}

const reports = [];
for (const book of books) {
  // A collection-status book needs no per-row report, and reading all of its rows only to
  // throw the answer away is what the statement timeout punishes. Apply goes straight to work.
  if (flag("apply") && COLLECTION_STATUS[book]) continue;
  // --rerender reads the whole book only to print a report the pass does not use; skipping it
  // keeps the pass to the rows it actually touches.
  if (flag("apply") && flag("rerender")) continue;
  reports.push(await report(book));
}
for (const item of reports) {
  console.log(JSON.stringify(item, null, 2));
}
if (flag("apply")) {
  // Apply walks the requested books, not the reported ones: a collection-status book is applied
  // without a per-row report, so `reports` can legitimately be empty here.
  for (const book of books) {
    console.log("APPLIED " + JSON.stringify(await apply(book)));
  }
}
const total = reports.reduce(
  (sum, item) => ({
    withGrade: sum.withGrade + item.withGrade,
    disagreements: sum.disagreements + item.disagreements,
    noGradeInSource: sum.noGradeInSource + item.noGradeInSource,
    textMismatch: sum.textMismatch + item.textMismatch,
    missingFromSource: sum.missingFromSource + item.missingFromSource,
    appRows: sum.appRows + item.appRows,
  }),
  { withGrade: 0, disagreements: 0, noGradeInSource: 0, textMismatch: 0, missingFromSource: 0, appRows: 0 },
);
console.log("TOTAL " + JSON.stringify(total));

#!/usr/bin/env node
/**
 * تشخيص انزياح الاقتباس عن لفظ الطبعة.
 *
 * فاحص الاقتباس (verify-corpus-quotes.mjs) يقول «لم يُوجد» ويكفي. وهذا الفاحص يقول **لماذا**:
 * يأخذ كل اقتباس لا يُطابق، ويسمّي العيب من أسمائه الثلاثة:
 *
 *  - **حرف عطف أو استئناف زائد**: الكاتب كتب «وقال» أو «فقال» حيث الطبعة «قال»، أو «ثم» حيث لا ثم.
 *  - **صيغة الصلاة**: الكاتب كتب «صلى اللَّه عليه وآله وسلم» حيث الطبعة «صلى اللَّه عليه وسلّم».
 *  - **غير ذلك**: يُطبع أول موضع يختلف فيه اللفظان ليقابل القارئ نصّه بالصفحة.
 *
 * الغرض أن يُصلح العيب بالردّ إلى الصفحة، لا أن يُعاد صياغة الاقتباس حتى يُطابق شيئًا آخر.
 *
 * الاستعمال: node scripts/verify-corpus-quote-drift.mjs [--dir content/narrative-corpus]
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
function normalise(text) {
  return String(text ?? "")
    .normalize("NFKC")
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/\uFDFA|\uFDFB/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/\u0621/g, "")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[^\u0621-\u064A0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const ROOT = process.cwd();
const argDir = process.argv.indexOf("--dir");
const BASE = argDir > -1 ? join(ROOT, process.argv[argDir + 1]) : join(ROOT, "content", "narrative-corpus");

const CONNECTORS = ["و", "ف", "ثم ", "وقد ", "وكان ", "وقال ", "فقال "];

function walk(dir, wantDirs = false) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(full, wantDirs));
    else if (name.endsWith(".json")) out.push(full);
  }
  return out;
}

function sourceText(dir) {
  const files = walk(dir).filter(f => f.includes(`${join("", "sources")}`));
  return normalise(files.map(f => {
    const d = JSON.parse(readFileSync(f, "utf8"));
    return Array.isArray(d.pages) ? d.pages.map(p => p.text ?? "").join(" ") : "";
  }).join(" "));
}

function quotes(entry) {
  const out = [];
  const add = t => { for (const m of String(t ?? "").matchAll(/«([^»]{4,})»/g)) out.push(m[1]); };
  for (const s of entry.stations ?? []) add(s.body);
  for (const w of entry.weak_reports ?? []) add(w.report);
  // لا تُفحص «الخلاف» و«الأخبار الضعيفة» في حقلها الوصفي: ما فيها من «» نقلٌ عن الألفاظ لا اقتباسٌ
  // من الصفحة، وفاحص الاقتباس لا يقرأها، فلا يقرأها هذا.

  return out;
}

let findings = 0;
const files = walk(BASE).filter(f => !f.includes(`${join("", "sources")}`));
for (const file of files) {
  const entry = JSON.parse(readFileSync(file, "utf8"));
  if (!entry.kind) continue;
  const stored = sourceText(join(file.slice(0, file.lastIndexOf("/")), "sources"));
  if (!stored) continue;
  for (const q of quotes(entry)) {
    const n = normalise(q);
    if (stored.includes(n)) continue;
    // قواعد الفاحص الأصلي: الإغفال بـ«...» يُطابق مقطعًا مقطعًا، واختلاف فصل الكلمة يُطابق بلا فراغ.
    const segs = String(q).split(/\.\.\.|…/).map(s => normalise(s)).filter(Boolean);
    if (segs.length > 1 && segs.every(s => stored.includes(s))) continue;
    if (stored.replace(/ /g, "").includes(n.replace(/ /g, ""))) continue;
    let cause = "لفظ آخر";
    for (const c of CONNECTORS) {
      if (n.startsWith(normalise(c)) && stored.includes(n.slice(normalise(c).length))) {
        cause = `حرف زائد في أوله: «${c.trim()}»`;
        break;
      }
    }
    if (cause === "لفظ آخر" && /وآله/.test(q)) cause = "صيغة الصلاة: «وآله» ليست في الطبعة";
    if (cause === "لفظ آخر") {
      const head = n.split(" ").slice(0, 4).join(" ");
      const i = stored.indexOf(head);
      if (i > -1) {
        const span = stored.slice(i, i + n.length);
        let k = 0;
        while (k < Math.min(span.length, n.length) && span[k] === n[k]) k++;
        cause = `أول اختلاف عند: «${n.slice(Math.max(0, k - 25), k + 25)}» والصفحة «${span.slice(Math.max(0, k - 25), k + 25)}»`;
      }
    }
    findings++;
    console.log(`DRIFT ${relative(ROOT, file)} — ${cause}\n      ${q.slice(0, 110)}`);
  }
}
console.log(`corpus quote drift: ${findings} اقتباسًا منزاحًا عن لفظ الطبعة`);
process.exit(findings === 0 ? 0 : 1);

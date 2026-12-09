#!/usr/bin/env node
/**
 * Proposes a category for every published article that has none.
 * Writes content/articles-classification.json; --apply writes the category
 * back into the article files. Rules are keyword weights, so low-confidence
 * rows are left for a human read instead of being guessed.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const DIR = path.join(process.cwd(), 'content', 'articles');
const APPLY = process.argv.includes('--apply');

const RULES = {
  aqeedah: ['العقيدة','التوحيد','أسماء الله','صفات','الإيمان','الغيب','الملائكة','القدر','الشفاعة','الولاء والبراء','البدعة','الشرك'],
  fiqh: ['الصلاة','الوضوء','الطهارة','الزكاة','الصيام','الحج','الفتوى','الحكم','حكم','البيع','الربا','النكاح','الطلاق','المواريث','الذبائح','الأضحية','اللباس','الختان','الجنائز','الوقف','اليمين','الكفارة','المعاملات','الحلال','الحرام'],
  history: ['غزوة','فتح','خلافة','الخليفة','الصحابة','الصحابي','السيرة','الهجرة','معركة','الدولة','الأموية','العباسية','العثمانية','قصة','التاريخ','المسجد النبوي','مكة','المدينة','الأنبياء','نبي','رسول'],
  quran: ['سورة','الآية','آية','تفسير','التجويد','القرآن','المصحف','الجزء','الحزب','الترتيل','الحفظ','القراءات','التدبر','المكي','المدني','النسخ','أسباب النزول'],
  tazkiyah: ['الذكر','الدعاء','التوبة','الاستغفار','القلب','الإخلاص','التقوى','الصبر','الشكر','الرضا','الخشوع','التربية','الأخلاق','الغيبة','النميمة','الحسد','الكبر','الرياء','السكينة','الطمأنينة','الرقائق','المواعظ','الفتور','الهم','الحزن'],
};


// Read by hand where the keyword score was too close to call.
const OVERRIDES = {
  "zikr-article-expansion-09": "fiqh",
  "zikr-article-expansion-14": "tazkiyah",
  "zikr-article-expansion-16": "fiqh",
  "zikr-article-expansion-18": "tazkiyah",
  "zikr-article-expansion-19": "tazkiyah",
  "zikr-article-expansion-20": "tazkiyah",
  "zikr-auto-0b06d06e79c6e0276fed73fa": "history",
  "zikr-auto-103e0bf8eb1f5ff36dc7866e": "history",
  "zikr-auto-6146570bac2bc454fbffb5a7": "tazkiyah",
  "zikr-auto-620a5bae21b4704689fb0b19": "fiqh",
  "zikr-auto-73fe6c274d6c5f7a56fc9353": "tazkiyah",
  "zikr-auto-759a2ed16d1f6dd32d5ca1cd": "tazkiyah",
  "zikr-auto-beb42df7c56adc0459f76163": "tazkiyah",
  "zikr-auto-c0df6e1e05201f1a5eb8ef0e": "history",
  "zikr-auto-da7b89a7ad787f0c8b79a7eb": "quran",
  "zikr-auto-ea03d713229ee95ffe5573ce": "history",
  "zikr-auto-eb3b31cee29b8aab7c92f2a8": "history",
  "zikr-auto-ef79776d5857a29e64408b3c": "quran",
  "zikr-deep-editorial-06": "tazkiyah",
  "zikr-deep-editorial-09": "tazkiyah",
  "zikr-deep-editorial-10": "quran",
  "zikr-deep-editorial-12": "tazkiyah",
  "zikr-guide-12": "tazkiyah",
  "zikr-guide-15": "tazkiyah",
  "zikr-guide-20": "tazkiyah",
  "zikr-guide-24": "tazkiyah",
};

const text = (row) => [row.title_ar, row.summary_ar, (row.content_ar ?? '').slice(0, 2500)].filter(Boolean).join(' ');
const count = (hay, needle) => hay.split(needle).length - 1;

const files = (await readdir(DIR)).filter((f) => f.endsWith('.json'));
const results = [];
let fixed = 0, unresolved = 0;

for (const file of files) {
  const full = path.join(DIR, file);
  const row = JSON.parse(await readFile(full, 'utf8'));
  if (row.published !== true) continue;
  if (row.category_id) continue;
  const body = text(row);
  const scores = Object.entries(RULES).map(([cat, words]) => {
    let score = 0;
    for (const w of words) score += count(body, w) * (row.title_ar?.includes(w) ? 3 : 1);
    return [cat, score];
  }).sort((a, b) => b[1] - a[1]);
  const [best, bestScore] = scores[0];
  const [, secondScore] = scores[1] ?? ['', 0];
  const chosen = OVERRIDES[row.slug] ?? best;
  const confident = Boolean(OVERRIDES[row.slug]) || (bestScore >= 4 && bestScore >= secondScore * 1.5);
  results.push({ slug: row.slug, title: row.title_ar, best: chosen, rule_best: best, bestScore, second: scores[1]?.[0], secondScore, confident, manual: Boolean(OVERRIDES[row.slug]) });
  if (confident) {
    fixed += 1;
    if (APPLY) {
      row.category_id = chosen;
      await writeFile(full, JSON.stringify(row, null, 2) + '\n', 'utf8');
    }
  } else unresolved += 1;
}

await writeFile(path.join(process.cwd(), 'content', 'articles-classification.json'), JSON.stringify({
  generated_at: new Date().toISOString(),
  applied: APPLY,
  confident: fixed,
  needs_review: unresolved,
  rows: results,
}, null, 2) + '\n', 'utf8');

console.log(JSON.stringify({ applied: APPLY, confident: fixed, needs_review: unresolved, sample_review: results.filter((r) => !r.confident).slice(0, 8).map((r) => `${r.slug}: ${r.best}/${r.bestScore} vs ${r.second}/${r.secondScore}`) }, null, 2));

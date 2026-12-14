/**
 * The six-question list: what the companion now puts in front of a visitor for each of the
 * questions people actually type. Run with:
 *   npx tsx scripts/eval/companion-six-questions.ts
 */
import { readFileSync } from 'node:fs';

import { COMFORT_STATES, detectComfortState } from '../../src/features/spiritual-ai/services/comfort';

const KEY = readFileSync(
  '/home/sandbox/.vault/supabase-secret-api-key-zikr-project-zqtssvlvmkzeeyqghqfk-24b0c0/password',
  'utf8',
).trim();
const BASE = 'https://zqtssvlvmkzeeyqghqfk.supabase.co/rest/v1';

const QUESTIONS = [
  'أشعر بالحزن والضيق هذه الأيام ولا أعرف ماذا أفعل',
  'عندي قلق شديد من المستقبل وأفكاري لا تهدأ',
  'أريد أن أشكر الله على نعمه التي لا تعد',
  'أذنبت كثيرا وأريد التوبة كيف أبدأ',
  'أستشير في قرار زواج وأحتاج صلاة الاستخارة',
  'توفي أبي وأنا حزين عليه ولا أدري ماذا أدعو له',
];

async function ayahText(surah: number, ayah: number): Promise<string> {
  const url = `${BASE}/quran_ayahs?select=surah_id,ayah_number,text_ar&surah_id=eq.${surah}&ayah_number=eq.${ayah}&limit=1`;
  const response = await fetch(url, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
  if (!response.ok) return 'تعذر الجلب';
  const rows = (await response.json()) as { text_ar?: string }[];
  return (rows[0]?.text_ar ?? '').replace(/\s+/g, ' ').trim();
}

async function main() {
  console.log(`المحطات الست (${COMFORT_STATES.length} حالات في الخريطة)`);
  for (const question of QUESTIONS) {
    const state = detectComfortState(question);
    console.log(`\n=== ${question}`);
    if (!state) {
      console.log('  لم تُطابق حالة، يبقى البحث النصي كما هو');
      continue;
    }
    console.log(`  الحالة: ${state.label}`);
    for (const ayah of state.ayat) {
      const text = await ayahText(ayah.surah, ayah.ayah);
      console.log(`  - ${ayah.surah}:${ayah.ayah} · ${ayah.note}`);
      console.log(`    ${text.slice(0, 110)}`);
    }
  }
}

void main();

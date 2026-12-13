/**
 * Curated map for the questions people actually type on the companion page.
 *
 * Lexical search cannot answer these: a question about sadness shares no word with
 * «ألا بذكر الله تطمئن القلوب» while it does share one with a tafsir paragraph about the
 * manna and quail. Rather than trust a score, these six states carry a short hand-checked
 * list of ayat, and every reference here was read back from quran_ayahs before it shipped.
 *
 * The list is deliberately small. It is a floor, not the whole answer: the rest of the
 * retrieval still runs, and the model (when it is available) still composes the reply.
 */

import { stripArabicMarks } from '@/lib/search/arabic-marks';

export type ComfortStateId = 'sadness' | 'anxiety' | 'gratitude' | 'regret' | 'decision' | 'loss';

export type ComfortAyah = {
  surah: number;
  ayah: number;
  /** Why this ayah belongs to this state, in one line. */
  note: string;
};

export type ComfortState = {
  id: ComfortStateId;
  label: string;
  keywords: string[];
  ayat: ComfortAyah[];
};

export const COMFORT_STATES: ComfortState[] = [
  {
    id: 'sadness',
    label: 'حزن وضيق',
    keywords: ['حزن', 'حزين', 'حزينة', 'ضيق', 'ضايق', 'مهموم', 'هم', 'كئيب', 'ابكي', 'أبكي', 'بكاء', 'وحدة', 'وحيد'],
    ayat: [
      { surah: 9, ayah: 40, note: '«لا تحزن إن الله معنا» — النهي عن الحزن مع معية الله' },
      { surah: 13, ayah: 28, note: 'طمأنينة القلب بذكر الله' },
      { surah: 94, ayah: 5, note: 'مع العسر يسر' },
      { surah: 94, ayah: 6, note: 'تكرار الوعد نفسه للتأكيد' },
    ],
  },
  {
    id: 'anxiety',
    label: 'قلق وخوف',
    keywords: ['قلق', 'خوف', 'خايف', 'خائف', 'توتر', 'متوتر', 'مستقبل', 'افكار', 'أفكار', 'وسواس', 'خوفا'],
    ayat: [
      { surah: 3, ayah: 173, note: '«حسبنا الله ونعم الوكيل» عند الخوف' },
      { surah: 65, ayah: 3, note: '«ومن يتوكل على الله فهو حسبه»' },
    ],
  },
  {
    id: 'gratitude',
    label: 'شكر',
    keywords: ['شكر', 'أشكر', 'اشكر', 'نعمة', 'نعمه', 'نعم', 'امتنان', 'الحمد', 'حمد'],
    ayat: [
      { surah: 14, ayah: 7, note: '«لئن شكرتم لأزيدنكم»' },
      { surah: 16, ayah: 18, note: '«وإن تعدوا نعمة الله لا تحصوها»' },
      { surah: 2, ayah: 152, note: '«فاذكروني أذكركم واشكروا لي»' },
    ],
  },
  {
    id: 'regret',
    label: 'ندم وذنب',
    keywords: ['ذنب', 'أذنبت', 'اذنبت', 'ذنوب', 'توبة', 'توبه', 'أتوب', 'اتوب', 'استغفر', 'استغفار', 'نادم', 'ندم', 'أخطأت'],
    ayat: [
      { surah: 39, ayah: 53, note: '«لا تقنطوا من رحمة الله» — باب التوبة مفتوح' },
      { surah: 66, ayah: 8, note: 'الأمر بالتوبة النصوح' },
      { surah: 3, ayah: 135, note: 'صفة التائبين: يذكرون الله فيستغفرون' },
    ],
  },
  {
    id: 'decision',
    label: 'قرار ومشورة',
    keywords: ['قرار', 'أستشير', 'استشير', 'استخارة', 'أختار', 'اختار', 'زواج', 'خطبة', 'عمل', 'وظيفة', 'سفر'],
    ayat: [
      { surah: 3, ayah: 159, note: '«فإذا عزمت فتوكل على الله» بعد المشورة' },
      { surah: 42, ayah: 38, note: '«وأمرهم شورى بينهم»' },
    ],
  },
  {
    id: 'loss',
    label: 'فقد ووفاة',
    keywords: ['توفي', 'توفى', 'مات', 'وفاة', 'فقدت', 'رحل', 'ميت', 'قبر', 'أبي', 'ابي', 'أمي', 'امي', 'عزاء'],
    ayat: [
      { surah: 2, ayah: 156, note: '«إنا لله وإنا إليه راجعون» عند المصيبة' },
      { surah: 2, ayah: 157, note: 'الصلاة والرحمة على الصابرين' },
    ],
  },
];

/** Normalize the question the same way the rest of the search does, then look for a state. */
export function detectComfortState(question: string): ComfortState | null {
  const normalized = stripArabicMarks(String(question ?? '').normalize('NFKC'))
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');

  // Match keywords as whole words. A substring test fired on «أهم دروسها» because it
  // contains «هم», so a question about a battle arrived carrying the sadness state and
  // left with verses about grief. That is a filler caused by a false match.
  const words = new Set(
    normalized
      .split(/[^\p{L}\p{N}]+/u)
      .map(word => word.replace(/^(?:ال|و|ف|ب|ل|ك|س)/, '').replace(/^ال/, ''))
      .filter(Boolean),
  );
  const says = (keyword: string) => {
    const k = keyword.replace(/ة/g, 'ه');
    if (k.includes(' ')) return normalized.includes(k);
    return words.has(k) || words.has(k.replace(/^(?:ال|و|ف|ب|ل|ك|س)/, '').replace(/^ال/, ''));
  };

  let best: { state: ComfortState; hits: number } | null = null;
  for (const state of COMFORT_STATES) {
    const hits = state.keywords.filter(says).length;
    if (hits > 0 && (!best || hits > best.hits)) best = { state, hits };
  }
  return best?.state ?? null;
}

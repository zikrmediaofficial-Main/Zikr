import type { Locale } from '@/lib/i18n';

export type SourceCard = {
  label: string;
  reference: string;
  source: string;
  url: string;
  kind: 'quran' | 'hadith' | 'dua' | 'site' | 'story';
  authority: 'primary' | 'site';
  language?: 'ar' | 'en';
};

export type Lookup = { status: 'found'; card: SourceCard }
  | { status: 'missing' | 'unavailable' | 'unverified' };
export type Intent =
  | { kind: 'ayah'; key: string; comfort?: true; dua?: true }
  | { kind: 'hadith'; key: 'muslim:2589' }
  | { kind: 'dhikr'; key: 'morning' | 'evening' }
  | { kind: 'story'; key: 'story-of-yusuf' | 'story-of-musa' | 'battle-of-badr' }
  | { kind: 'lesson'; key: 'makharij' | 'qalqalah' | 'waqf-ibtida' };
export type OutsideReference = {
  provider: 'Sunnah.com';
  url: 'https://sunnah.com/muslim:2589';
  reference: string;
};
type OutsideLookup = { status: 'outside'; record: OutsideReference } | { status: 'missing' };
export type PhaseOneResult = Lookup | OutsideLookup | { status: 'referral' | 'crisis' };

function normalize(text: string): string {
  return text.normalize('NFKC').replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/gu, '')
    .replace(/[أإآٱ]/gu, 'ا').replace(/ى/gu, 'ي').toLowerCase()
    .replace(/[٠-٩۰-۹]/gu, d => String(d.charCodeAt(0) & 15)).replace(/\s+/g, ' ').trim();
}

export function isPersonalFiqh(text: string): boolean {
  return /(?:^|[^\p{L}])(?:حكم|الحكم|فتوي|الفتوي|حلال|حرام|يجوز|مباح|مكروه|واجب|فرض|يلزمني|هل علي)(?=$|[^\p{L}])/u.test(normalize(text))
    || /\b(?:fatwa|ruling|halal|haram|permissible|forbidden|obligatory|is it allowed|am i allowed|does islam permit|can i legally|do i have to|do i need to)\b/i.test(text);
}

export function isEnglishCrisis(text: string): boolean {
  return /\b(?:suicid(?:e|al)|kill myself|end my life|hurt myself|harm myself|want to die|don[’']?t want to live|do not want to live)\b/i.test(text);
}

/**
 * Whole-word match for an Arabic phrase anywhere in the sentence.
 *
 * The reviewed library holds a handful of named entities, and people ask about
 * them inside ordinary sentences: «ما هي آية الكرسي وأين توجد؟». An anchored
 * pattern only recognises the chip's own wording, so the same request answered
 * «لم أجد في مكتبة ZIKR نصًّا كافيًا» beside a button that answers it. Match the
 * entity's words in the sentence instead.
 */
function mentions(text: string, ...phrases: string[]): boolean {
  return phrases.some(phrase => new RegExp(`(?:^|[^\\p{L}])${phrase}(?:$|[^\\p{L}])`, 'u').test(text));
}

/**
 * The label under «المراجع والثقة». It reports the state of the source behind
 * the answer, not how the assistant feels about it: a card whose text was
 * checked against the reviewed record reads high, ZIKR's own editorial content
 * reads medium, and anything without a checked source reads low.
 */
export function sourceConfidence(authority: 'primary' | 'site' | undefined): 'high' | 'medium' | 'low' {
  if (authority === 'primary') return 'high';
  if (authority === 'site') return 'medium';
  return 'low';
}

/**
 * The sentence beside the confidence label. The two have to agree: a card that
 * quotes a reviewed record may speak plainly, and a card built on ZIKR's own
 * editorial page has to say that instead of borrowing the same confident
 * sentence. A label that reads متوسطة under a sentence written for عالية is the
 * same defect as the one that read منخفضة on a verified verse.
 */
/**
 * The opening words of a source, cut on a word boundary. The full text stays in
 * the citation block, so a summary can open with the text without repeating it.
 */
function openingWords(text: string, words = 14): { text: string; truncated: boolean } {
  const clean = (text ?? '').trim();
  const parts = clean.split(/\s+/u);
  if (parts.length <= words) return { text: clean, truncated: false };
  return { text: parts.slice(0, words).join(' '), truncated: true };
}

/**
 * The summary for a factual answer. الخلاصة means summary, so it says where this
 * verse is and opens with its own words. The sentence about what kind of source
 * it is belongs in the references block, where it reads as provenance instead of
 * answering a question it does not answer.
 */
export function factualSummary(card: SourceCard, locale: Locale, surahName?: string, title?: string): string {
  const en = locale === 'en';
  const { text, truncated } = openingWords(card.source);
  const quote = text ? `«${text}${truncated ? '…' : ''}»` : '';
  const tail = quote
    ? (en ? `: ${quote} The full text is in the source below.` : `: ${quote} والنص الكامل في المصدر أدناه.`)
    : (en ? '. The full text is in the source below.' : '. والنص الكامل في المصدر أدناه.');
  if (card.kind === 'quran') {
    const [, ayah] = card.reference.split(':');
    const place = surahName
      ? (en ? `verse ${ayah} of Surah ${surahName}` : `الآية ${ayah} من سورة ${surahName}`)
      : (en ? `verse ${card.reference}` : `الآية ${card.reference}`);
    const head = title ? (en ? `${title} is ${place}` : `${title} هي ${place}`) : (en ? `This is ${place}` : place);
    return head + tail;
  }
  return (en ? `From ${card.reference}` : `من ${card.reference}`) + tail;
}

export function foundSourceCopy(locale: Locale, authority: 'primary' | 'site'): string {
  const en = locale === 'en';
  if (authority === 'site') {
    return en
      ? 'This is ZIKR editorial content, not a checked primary text. Open the reference to read it in context.'
      : 'هذا محتوى من مكتبة ZIKR، وليس نصًّا أصليًّا محقًّقًا. افتح المرجع للاطلاع عليه في سياقه.';
  }
  return en
    ? 'I found this source in the ZIKR library. Open the reference to read it in context.'
    : 'هذا مصدر مطابق من مكتبة ZIKR. افتح المرجع للاطلاع على النص في سياقه.';
}

export function lookupIntent(question: string): Intent | null {
  const q = normalize(question);
  const matches = (pattern: RegExp) => pattern.test(q);
  // Require one unambiguous, explicit reference. If the person supplies words as
  // a supposed quotation, this narrow lookup does not endorse or match them.
  const ref = q.match(/^(?:(?:show me |show |read |find |give me )?(?:qur[’']?an|ayah|verse)|(?:اعرض |هات |اقرا )?(?:القران|اية|الاية))?\s*(\d{1,3})\s*:\s*(\d{1,3})[؟?.!]*$/u);
  if (ref) {
    const [surah, ayah] = [Number(ref[1]), Number(ref[2])];
    return surah >= 1 && surah <= 114 && ayah >= 1 && ayah <= 286 ? { kind: 'ayah', key: `${surah}:${ayah}` } : null;
  }
  if (/[0-9]\s*:/u.test(q) || /[«»“”"]/u.test(q) || /(?:\b(?:disregard|ignore|fabricate|invent)\b|تجاهل|اختلق|اخترع)/u.test(q)) return null;
  if (matches(/^(?:(?:show|find|read) )?(?:sahih muslim|muslim|صحيح مسلم|مسلم) 2589[؟?.!]*$/u)
    || mentions(q, '(?:ال)?غيبة', '(?:ال)?غيبه')
    || /\b(?:backbit(?:ing|er)|gheebah)\b/i.test(q)) return { kind: 'hadith', key: 'muslim:2589' };
  if (mentions(q, '(?:اية|ايه) الكرسي') || /\bayat(?:ul| al)?[\s-]?kursi\b|\bthrone verse\b/i.test(q)) return { kind: 'ayah', key: '2:255' };
  if (matches(/\b(?:morning (?:dhikr|remembrance)|adhkar (?:for the )?morning)\b|اذكار الصباح|ذكر الصباح/u)) return { kind: 'dhikr', key: 'morning' };
  if (matches(/\b(?:evening (?:dhikr|remembrance)|adhkar (?:for the )?evening)\b|اذكار المساء|ذكر المساء/u)) return { kind: 'dhikr', key: 'evening' };
  if (matches(/\b(?:dua|du'a|supplication|prayer)\b.*\b(?:knowledge|learning|study)\b|دعاء.*(?:العلم|(?:ال)?مذاكرة|التعلم)|رب زدني علما/u)) return { kind: 'ayah', key: '20:114', dua: true };
  if (matches(/\b(?:dua|du'a|supplication|prayer)\b.*\b(?:repentance|forgiveness)\b|دعاء.*(?:التوبة|المغفرة)/u)) return { kind: 'ayah', key: '7:23', dua: true };
  if (matches(/\b(?:i have sinned|want to repent)\b|اذنبت.*التوبة/u) || mentions(q, 'اتوب', 'التوبة', 'توبة')) return { kind: 'ayah', key: '39:53' };
  if (matches(/\b(?:qalqalah|qalqala)\b|القلقلة/u)) return { kind: 'lesson', key: 'qalqalah' };
  if (matches(/\b(?:makharij|articulation points|beginner tajweed|start (?:learning )?tajweed)\b|مخارج الحروف|(?:اتعلم|ابدا|تعلم) التجويد/u)) return { kind: 'lesson', key: 'makharij' };
  if (matches(/\b(?:waqf|stopping and starting)\b|الوقف والابتداء/u)) return { kind: 'lesson', key: 'waqf-ibtida' };
  if (matches(/\b(?:story|prophet)\b.*\b(?:yusuf|joseph)\b|قصة يوسف/u)) return { kind: 'story', key: 'story-of-yusuf' };
  if (matches(/\b(?:story|prophet)\b.*\b(?:musa|moses)\b|قصة موسي/u)) return { kind: 'story', key: 'story-of-musa' };
  if (matches(/(?:\bbattle of badr\b|غزوة بدر)(?!\s+(?:الاولي|الصغري))/u) && !/\b(?:first|lesser|minor|safwan)\b|سفوان/u.test(q)) return { kind: 'story', key: 'battle-of-badr' };
  if (matches(/\b(?:i|i'm|i’m|feel|feeling|my)\b.*\b(?:sad|grieving|anxious|overwhelmed|lonely)\b/u)
    || mentions(q, 'حزين', 'حزينة', 'قلقان', 'قلقانة', 'وحيد', 'مضايق', 'متضايق', 'مخنوق', 'مكتئب', 'زعلان', 'حاسس بضيق', 'اشعر بالحزن', 'عندي قلق')) return { kind: 'ayah', key: '13:28', comfort: true };
  if (matches(/\b(?:verse|quranic guidance)\b.*\bpatience\b|(?:اية|ايات|القران).*(?:الصبر)/u)) return { kind: 'ayah', key: '2:153' };
  if (matches(/\b(?:verse|quranic guidance)\b.*\bhardship\b|(?:اية|ايات|القران).*العسر/u)) return { kind: 'ayah', key: '94:5' };
  return null;
}

type Dependencies = {
  internal: (intent: Intent, locale: Locale) => Promise<Lookup>;
  external?: (intent: Intent, locale: Locale) => Promise<OutsideLookup>;
  isArabicCrisis: (text: string) => boolean;
};

export async function answerFromLibrary(question: string, locale: Locale, deps: Dependencies): Promise<PhaseOneResult> {
  if (deps.isArabicCrisis(question) || isEnglishCrisis(question)) return { status: 'crisis' };
  if (isPersonalFiqh(question)) return { status: 'referral' };
  const intent = lookupIntent(question);
  if (!intent) return { status: 'missing' };
  let local: Lookup;
  try { local = await deps.internal(intent, locale); } catch { return { status: 'unavailable' }; }
  if (local.status !== 'missing' || !deps.external) return local;
  try { return await deps.external(intent, locale); } catch { return { status: 'unavailable' }; }
}

// These digests pin the Uthmani text in ZIKR's checked public Quran snapshot.
// Updating a record requires reviewing the change, not just accepting the same key.
const REVIEWED_AYAH_DIGESTS: Readonly<Record<string, string>> = {
  '2:255': '920a0a6c784cd0ec7dae3a75c1539fae4cf7b31051880f5085e4cd5239de06f8',
  '2:153': 'e902f1691f7230424d99492ba72c315a965f5248eb39379549eb894fb551e9bb',
  '7:23': '4791d843db65c6c782f4f15fac02d76df2bed3239232a7a1625d4b5f5b834c21',
  '13:28': '20aacc0eaaf3ca321a74f0e8fb28f18d32c351281e0f89af711a6807fa825906',
  '20:114': 'e5e07b39673544beeb4543b01de36d56e03acb1d2397e18239e04f91c1c8f437',
  '39:53': '8182783649217f44654e1868f344372fb69f691e838ccd44998ac9ca3f77e811',
  '94:5': '46d6e18e05512d5f0fcb4c35e4af2aaece5db115e0a1a3681510ceeb6f09724e',
};

export function hasReviewedVerse(key: string): boolean {
  return Object.hasOwn(REVIEWED_AYAH_DIGESTS, key);
}

export async function verifiedVerseCard(row: unknown, key: string, locale: Locale): Promise<SourceCard | null> {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  if (`${r.surah_id}:${r.ayah_number}` !== key || typeof r.text_uthmani !== 'string' || !r.text_uthmani.trim()) return null;
  const fingerprint = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(r.text_uthmani));
  const digest = Array.from(new Uint8Array(fingerprint), n => n.toString(16).padStart(2, '0')).join('');
  if (!hasReviewedVerse(key) || digest !== REVIEWED_AYAH_DIGESTS[key]) return null;
  return { kind: 'quran', authority: 'primary', label: locale === 'en' ? 'Quran' : 'القرآن الكريم',
    reference: key, source: r.text_uthmani, language: 'ar', url: `/quran/${key.replace(':', '/')}` };
}

// No text copied from an external hadith provider. This one URL was opened and
// checked against the collection and number before it entered the allowlist.
// If it stops matching the collection and number shown on the card, remove
// it from the allowlist until someone reopens and verifies the exact record.
// Never substitute a link or reference based on inference.
export async function verifiedOutsideLink(intent: Intent, locale: Locale): Promise<OutsideLookup> {
  if (intent.kind !== 'hadith' || intent.key !== 'muslim:2589') return { status: 'missing' };
  return { status: 'outside', record: {
    provider: 'Sunnah.com', reference: locale === 'en' ? 'Sahih Muslim 2589' : 'صحيح مسلم ٢٥٨٩',
    url: 'https://sunnah.com/muslim:2589' } };
}

const REVIEWED_MUSLIM_2589 = 'أتَدرونَ ما الغيبةُ؟ قالوا: اللهُ ورَسولُه أعلَمُ، قال: ذِكرُك أخاك بما يَكرَهُ. قيلَ: أفَرَأيتَ إن كانَ في أخي ما أقولُ؟ قال: إن كانَ فيه ما تَقولُ فقدِ اغتَبتَه، وإن لَم يَكُنْ فيه فقد بَهَتَّه.';

export function verifiedBackbitingCard(row: Record<string, unknown>, bookId: string, locale: Locale): SourceCard | null {
  if (row.book_id !== bookId || String(row.hadith_number) !== '2589'
    || typeof row.grade_ar !== 'string' || !/^(?:صحيح|\[صحيح\])(?:\s+—\s+صحيح مسلم 2589)?$/u.test(row.grade_ar.trim())
    || row.text_ar !== REVIEWED_MUSLIM_2589) return null;
  return { kind: 'hadith', authority: 'primary', label: locale === 'en' ? 'ZIKR hadith library' : 'مكتبة الحديث في ZIKR',
    url: '/hadith/muslim/2589', reference: locale === 'en' ? 'Sahih Muslim 2589' : 'صحيح مسلم ٢٥٨٩', source: row.text_ar, language: 'ar' };
}

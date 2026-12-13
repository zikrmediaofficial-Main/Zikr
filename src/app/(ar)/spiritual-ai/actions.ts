
'use server';

import { headers } from 'next/headers';
import { consumeSpiritualAiRateLimit } from '@/features/spiritual-ai/services/rate-limit';
import { getTrustedClientAddress } from '@/lib/request/client-address';
import { classifyQuestion, isCrisisMessage } from '@/features/spiritual-ai/services/policy';
import { recordAnswerRating } from '@/features/spiritual-ai/services/answer-ratings';
import { buildWeeklyPlan, type WeeklyPlan } from '@/features/spiritual-ai/services/weekly-plan';
import { answerFromLibrary, factualSummary, foundSourceCopy, isEnglishCrisis, isPersonalFiqh, lookupIntent, sourceConfidence, verifiedOutsideLink, type OutsideReference, type SourceCard } from '@/features/spiritual-ai/services/phase-one';
import { getSurahName } from '@/features/quran/utils/surah-names';
import { searchReviewedLibrary } from '@/features/spiritual-ai/services/phase-one-library';

export interface ChatResult {
  message: string;
  type: 'fatwa' | 'spiritual' | 'dhikr' | 'general' | 'plan';
  plan?: WeeklyPlan;
  verses?: { text: string; reference: string }[];
  dhikr?: string[];
  citations?: (Omit<SourceCard, 'url'> & { url?: string })[];
  outsideReference?: OutsideReference;
  confidence: 'high' | 'medium' | 'low';
  /** What kind of source this is (digest-verified text or ZIKR editorial page), shown with the citations. */
  provenance?: string;
  scholarNotice: string;
  error?: string;
  modelError?: string;
  methodNote?: { label: string; source: string };
  layers?: { summary: string; step?: string };
}

const SCHOLAR_NOTICE =
  'تنبيه: هذا إرشاد معرفي وروحاني وليس فتوى مُلزِمة. في النوازل والأحكام الشخصية راجع دار إفتاء أو عالمًا مؤهلًا.';
const RATE_LIMITED_MESSAGE = 'وصلت إلى الحد المؤقت لاستخدام المساعد. حاول مرة أخرى بعد عشر دقائق.';

const CRISIS_MESSAGE =
  'أنا آسف لأنك تمر بهذا الألم. حياتك مهمة، ولا يجب أن تواجه هذا وحدك. إذا كنت تفكر الآن في إيذاء نفسك أو الانتحار، فاتصل فورًا برقم الطوارئ المحلي أو 112/911، واذهب إلى أقرب قسم طوارئ، واطلب من شخص موثوق أن يبقى معك. إذا كنت في الولايات المتحدة أو كندا فاتصل أو أرسل رسالة إلى 988. لا أستطيع تقديم أي وسيلة لإيذاء النفس، لكن يمكنني البقاء معك للبحث عن خطوة آمنة الآن.';


export async function sendChatMessage(userMessage: string, locale: unknown): Promise<ChatResult> {
  const en = locale === 'en';
  const lang = en ? 'en' : 'ar';
  const copy = (ar: string, english: string) => en ? english : ar;
  const scholarNotice = copy(SCHOLAR_NOTICE, 'This is educational and spiritual guidance, not a binding fatwa. For personal rulings or new cases, consult a qualified scholar or fatwa authority.');
  const reply = (message: string, type: ChatResult['type'] = 'general', error?: string, confidence: ChatResult['confidence'] = 'low'): ChatResult => ({
    message, type, confidence, scholarNotice, ...(error ? { error } : {}),
  });
  const normalizedMessage = typeof userMessage === 'string' ? userMessage.slice(0, 1200).trim() : '';
  if (normalizedMessage.length < 3) return reply(copy('يرجى كتابة سؤال أوضح من ثلاثة أحرف على الأقل.', 'Write a question of at least three characters.'), 'general', 'message_too_short');
  if (isCrisisMessage(normalizedMessage) || isEnglishCrisis(normalizedMessage)) {
    return {
      ...reply(copy(CRISIS_MESSAGE, 'If you may hurt yourself now, call your local emergency number or go to the nearest emergency department. Ask someone you trust to stay with you. In the US or Canada, call or text 988.'), 'spiritual', 'crisis_safety'),
      scholarNotice: copy('هذه رسالة أمان عاجلة وليست فتوى أو علاجًا. تواصل الآن مع الطوارئ وشخص موثوق بالقرب منك.', 'This is urgent safety information, not treatment or a fatwa. Contact emergency services and someone you trust nearby.'),
    };
  }
  if (isPersonalFiqh(normalizedMessage)) return {
    ...reply(copy('لا أصدر أحكامًا شرعية. اعرض تفاصيل سؤالك على عالم أو دار إفتاء مؤهلة.', 'I do not issue religious rulings. Take the details of your question to a qualified scholar or fatwa authority.'), 'fatwa'),
    scholarNotice: copy('تنبيه فقهي: هذه إجابة معرفية مبنية على المصادر المسترجعة وليست فتوى مُلزِمة. في الأحكام الشخصية والنوازل اعرض التفاصيل على عالم أو دار إفتاء مؤهلة.', scholarNotice),
  };
  try {
    const requestHeaders = await headers();
    const clientAddress = getTrustedClientAddress(requestHeaders.get('x-real-ip'), requestHeaders.get('x-forwarded-for'));
    if (!(await consumeSpiritualAiRateLimit(clientAddress))) {
      return reply(copy(RATE_LIMITED_MESSAGE, 'You reached the temporary limit. Try again in ten minutes.'), 'general', 'rate_limited');
    }
  } catch {
    // Existing shared limiter is best effort. Phase one cannot incur model/provider spend.
    console.warn('[spiritual-ai] shared limiter unavailable');
  }

  if (!lookupIntent(normalizedMessage) && (classifyQuestion(normalizedMessage) === 'plan' || /\bweekly worship plan\b/i.test(normalizedMessage))) {
    const message = copy('خطة مقترحة للقراءة والذكر، مش فتوى ومش إلزام.', 'A suggested reading and remembrance plan, not a fatwa or an obligation.');
    return { ...reply(message, 'plan'), plan: buildWeeklyPlan(undefined, lang) };
  }

  const result = await answerFromLibrary(normalizedMessage, lang, {
    internal: searchReviewedLibrary,
    isArabicCrisis: isCrisisMessage,
    external: verifiedOutsideLink, // Verified public link only; no provider request and no Quran Foundation adapter.
  });
  if (result.status === 'unavailable' || result.status === 'unverified') {
    return reply(copy('بحث مكتبة ZIKR غير متاح الآن أو تعذر التحقق من المصدر. جرّب مرة أخرى لاحقًا.', 'ZIKR search is unavailable or the source could not be verified. Try again later.'), 'general', 'library_unavailable');
  }
  if (result.status === 'outside') {
    const message = copy('لم أجد مصدرًا مطابقًا في مكتبة ZIKR. يوجد مرجع من خارج ZIKR.', 'I did not find a matching ZIKR source. There is a reference from outside ZIKR.');
    return { ...reply(message), outsideReference: result.record };
  }
  if (result.status !== 'found') {
    return reply(copy('لم أجد في مكتبة ZIKR نصًّا كافيًا لهذا السؤال ضمن المصادر التي بحثت فيها.', 'I could not find a suitable source for this question in the part of the ZIKR library I searched.'), 'general', 'no_source');
  }
  const intent = lookupIntent(normalizedMessage);
  const comfort = intent?.kind === 'ayah' && intent.comfort;
  const dua = intent?.kind === 'ayah' && intent.dua;
  const ayahKey = intent?.kind === 'ayah' ? intent.key : null;
  const surahName = ayahKey ? getSurahName(Number(ayahKey.split(':')[0])) : undefined;
  const ayahTitle = ayahKey === '2:255' ? copy('آية الكرسي', 'Ayat al-Kursi') : undefined;
  const message = comfort
    ? copy('آسف إنك بتمرّ بده. دي آية من مكتبة ZIKR ممكن تقرأها بهدوء، وممكن تتكلم مع حد بتثق فيه لو حابب.', 'I’m sorry you’re going through this. Here is a verse from ZIKR you can read at your own pace. You can also talk with someone you trust.')
    : factualSummary(result.card, lang, surahName, ayahTitle);
  return { ...reply(message, comfort ? 'spiritual' : dua || intent?.kind === 'dhikr' ? 'dhikr' : 'general', undefined, sourceConfidence(result.card.authority)),
    citations: [result.card], provenance: foundSourceCopy(lang, result.card.authority), layers: { summary: message, step: copy('افتح المصدر واقرأه في سياقه.', 'Open the source and read it in context.') } };
}

/**
 * Records one rating in the aggregate table: type, references, verdict. The
 * question stays on the device. Called from the page after the local log is
 * updated, so a failure here never loses the reader's answer.
 */
export async function recordAnswerRatingAction(input: {
  answerType: string;
  references: string[];
  rating: 'useful' | 'not-useful';
}): Promise<void> {
  await recordAnswerRating(input);
}

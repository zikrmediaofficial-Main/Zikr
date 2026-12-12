import type { Locale } from '@/lib/i18n';

/**
 * The companion's own words, in both languages.
 *
 * The English route (/en/spiritual-ai) is a generated mirror of the Arabic page, so it
 * renders whatever the Arabic component renders. Every string in that component used to
 * be hardcoded Arabic, which is why the English page showed an Arabic tool under English
 * site chrome. The copy lives here instead, keyed by meaning, and the page reads the
 * locale from the language provider.
 *
 * The fiqh disclaimer is part of this copy and is translated as a statement, not softened:
 * it keeps saying that this is knowledge-based guidance, not a binding fatwa, and that
 * personal rulings belong with a qualified scholar or a fatwa authority. It stays where it
 * is on the page, always visible, never dismissible.
 *
 * The answer content itself is not here: the library is Arabic scripture and commentary,
 * and the answer is served from it as it is. This module only translates the tool.
 */

const ar = {
  title: 'الرفيق الروحاني',
  subtitle: 'مساعدك الإسلامي — فتاوى · إرشاد روحاني · أذكار',
  intro:
    'اسألني في القرآن والتفسير والحديث والسيرة والفقه والأخلاق والأذكار وقصص الأنبياء والغزوات والفتوحات، وسأبحث أولًا في مكتبة ZIKR وأعرض المصادر المتاحة بوضوح.',
  chips: [
    'أشعر بالحزن والضيق هذه الأيام ولا أعرف ماذا أفعل',
    'ما حكم الإسلام في الربا والقروض البنكية بالفائدة؟',
    'عندي قلق شديد من المستقبل وأفكاري لا تهدأ',
    'أذنبت كثيرًا وأريد التوبة، كيف أبدأ؟',
    'أحتاج أدعية وأذكار لتيسير الرزق',
    'ما حكم الغيبة والنميمة في الإسلام؟',
    'أريد شرحًا مبسطًا لحديث أو آية مع مصدرها',
    'ما قصة غزوة بدر وما أهم دروسها؟',
    'اعمل لي خطة عبادة أسبوعية',
  ],
  saveChat: 'احفظ المحادثة',
  shareImage: 'مشاركة كصورة',
  shareImageBusy: 'بجهّز الصورة…',
  shareNoteShared: 'اتجهّزت الصورة واتفتح اختيار المشاركة.',
  shareNoteDownloaded: 'اتجهّزت الصورة واتنزلت على الجهاز.',
  shareNoteFailed: 'مش قادر أجهّز الصورة على المتصفح ده.',
  savedChats: (count: string) => `المحادثات المحفوظة (${count})`,
  saveNamePlaceholder: 'اسم المحادثة',
  save: 'حفظ',
  cancel: 'إلغاء',
  searchSavedPlaceholder: 'ابحث في المحادثات المحفوظة',
  noSavedMatch: 'مفيش محادثة بالاسم أو الكلمة دي.',
  deleteChat: (name: string) => `احذف محادثة ${name}`,
  delete: 'حذف',
  defaultChatName: (n: string) => `محادثة ${n}`,
  chatTitleForImage: 'محادثة الرفيق الروحاني',
  avatarLetter: 'ر',
  messageCount: (count: string) => `${count} رسالة`,
  shareChatAria: (name: string) => `شارك محادثة ${name} كصورة`,
  shareChatShort: 'صورة',
  listenAndRead: 'اسمع واقرا',
  listenAndReadOn: ' · شغال',
  newChat: 'بدء محادثة جديدة',
  logToggle: 'سجل الإجابات',
  logTitle: (count: number) => `سجل الإجابات (${count})`,
  logAll: 'كل الإجابات',
  logUnhelpfulOnly: 'اللي مش مفيد بس',
  logClear: 'مسح',
  logEmpty: 'مفيش إجابات محفوظة لسه. كل إجابة بتتسجل هنا لما تسأل.',
  logEmptyUnhelpful: 'مفيش إجابة متقيّمة «مش مفيد».',
  logEntryMeta: (type: string, sources: number, rating: string) => `${type} · ${sources} مرجع · ${rating}`,
  logRatingUseful: 'مفيد',
  logRatingUnhelpful: 'مش مفيد',
  logRatingNone: 'بلا تقييم',
  logFromSourcesOnly: 'الإجابة دي من المصادر بس: ',
  speakAnswer: 'اسمع الإجابة',
  stopSpeaking: 'إيقاف الصوت',
  speakAria: 'اسمع الإجابة بصوت الجهاز',
  stopSpeakingAria: 'إيقاف القراءة الصوتية',
  summaryHeading: 'الخلاصة',
  evidenceHeading: 'الدليل',
  dhikrHeading: 'أذكار مقترحة',
  referencesHeading: 'المراجع والثقة',
  confidence: (level: 'high' | 'medium' | 'low') =>
    `الثقة: ${level === 'high' ? 'عالية' : level === 'medium' ? 'متوسطة' : 'منخفضة'}`,
  authorityPrimary: 'مصدر أصلي/نصي',
  authoritySite: 'محتوى ZIKR',
  authorityFallback: 'مصدر مساعد',
  planHeading: 'خطة الأسبوع',
  planDaily: 'كل يوم:',
  stepHeading: 'خطوة النهاردة',
  ratePrompt: 'الإجابة دي:',
  composerPlaceholder: 'اكتب سؤالك أو ما تشعر به...',
  composerAria: 'رسالتك للرفيق الروحاني',
  send: 'إرسال',
  sendAria: 'إرسال الرسالة',
  // The fiqh disclaimer, verbatim and always visible.
  disclaimer:
    'الإجابات مبنية على المصادر المسترجعة من ZIKR وليست بديلًا عن الفتوى الرسمية أو العالم المتخصص',
  serviceError:
    'تعذر الوصول إلى خدمة الإجابة الآن. حاول مرة أخرى، ويمكنك تصفح مصادر القرآن والحديث في مكتبة ZIKR مباشرة.',
  badges: {
    fatwa: 'فتوى شرعية',
    spiritual: 'إرشاد روحاني',
    dhikr: 'أذكار ودعاء',
    general: 'معلومة إسلامية',
    plan: 'خطة عبادة أسبوعية',
  } as Record<string, string>,
  modelErrors: {
    no_key: 'مفتاح النموذج مش متسجل على السيرفر',
    quota: 'حد استخدام النموذج خلص',
    unavailable: 'النموذج مش متاح دلوقتي',
    auth: 'مفتاح النموذج مرفوض',
    model: 'اسم النموذج مش موجود',
    timeout: 'النموذج خد وقت أطول من المسموح',
    empty: 'النموذج رجع رد فاضي',
    uncited: 'الإجابة ماجابتش أي مرجع من المصادر',
    unknown: 'خطأ غير معروف',
  } as Record<string, string>,
};

type Copy = typeof ar;

const en: Copy = {
  title: 'Spiritual Companion',
  subtitle: 'Your Islamic assistant — rulings, spiritual guidance, remembrance',
  intro:
    'Ask about the Quran, tafsir, hadith, the Prophet\'s life, fiqh, character, remembrance, the stories of the prophets, the battles and the conquests. I search the ZIKR library first and show the sources I found.',
  chips: [
    'I feel sad and low these days and I do not know what to do',
    'What does Islam say about interest and bank loans?',
    'I am very anxious about the future and my thoughts will not settle',
    'I have sinned a lot and want to repent. Where do I start?',
    'I need supplications and remembrance for ease in provision',
    'What is backbiting and tale-carrying in Islam?',
    'Explain a hadith or a verse to me simply, with its source',
    'What is the story of the Battle of Badr and its lessons?',
    'Make me a weekly worship plan',
  ],
  saveChat: 'Save conversation',
  shareImage: 'Share as image',
  shareImageBusy: 'Preparing the image…',
  shareNoteShared: 'The image is ready and the share sheet is open.',
  shareNoteDownloaded: 'The image is ready and was downloaded to this device.',
  shareNoteFailed: 'This browser cannot prepare the image.',
  savedChats: (count: string) => `Saved conversations (${count})`,
  saveNamePlaceholder: 'Conversation name',
  save: 'Save',
  cancel: 'Cancel',
  searchSavedPlaceholder: 'Search saved conversations',
  noSavedMatch: 'No conversation matches that name or word.',
  deleteChat: (name: string) => `Delete conversation ${name}`,
  delete: 'Delete',
  defaultChatName: (n: string) => `Conversation ${n}`,
  chatTitleForImage: 'Spiritual Companion conversation',
  avatarLetter: 'S',
  messageCount: (count: string) => `${count} messages`,
  shareChatAria: (name: string) => `Share conversation ${name} as an image`,
  shareChatShort: 'Image',
  listenAndRead: 'Listen and read',
  listenAndReadOn: ' · on',
  newChat: 'Start a new conversation',
  logToggle: 'Answer log',
  logTitle: (count: number) => `Answer log (${count})`,
  logAll: 'All answers',
  logUnhelpfulOnly: 'Not useful only',
  logClear: 'Clear',
  logEmpty: 'No answers saved yet. Every answer is recorded here when you ask.',
  logEmptyUnhelpful: 'No answer is rated "not useful".',
  logEntryMeta: (type: string, sources: number, rating: string) => `${type} · ${sources} sources · ${rating}`,
  logRatingUseful: 'useful',
  logRatingUnhelpful: 'not useful',
  logRatingNone: 'unrated',
  logFromSourcesOnly: 'This answer comes from the sources alone: ',
  speakAnswer: 'Listen to the answer',
  stopSpeaking: 'Stop audio',
  speakAria: 'Listen to the answer in the device voice',
  stopSpeakingAria: 'Stop reading aloud',
  summaryHeading: 'Summary',
  evidenceHeading: 'Evidence',
  dhikrHeading: 'Suggested remembrance',
  referencesHeading: 'Sources and confidence',
  confidence: (level: 'high' | 'medium' | 'low') =>
    `Confidence: ${level === 'high' ? 'high' : level === 'medium' ? 'medium' : 'low'}`,
  authorityPrimary: 'Primary text',
  authoritySite: 'ZIKR content',
  authorityFallback: 'Supporting source',
  planHeading: 'This week',
  planDaily: 'Every day:',
  stepHeading: "Today's step",
  ratePrompt: 'This answer:',
  composerPlaceholder: 'Write your question, or what you are feeling…',
  composerAria: 'Your message to the Spiritual Companion',
  send: 'Send',
  sendAria: 'Send the message',
  // The fiqh disclaimer, translated as a statement of the same force.
  disclaimer:
    'Answers are built on sources retrieved from ZIKR. They are not a substitute for an official fatwa or for a qualified scholar.',
  serviceError:
    'The answer service cannot be reached right now. Try again; you can also read the Quran and hadith sources in the ZIKR library directly.',
  badges: {
    fatwa: 'Fiqh ruling',
    spiritual: 'Spiritual guidance',
    dhikr: 'Remembrance and supplication',
    general: 'Islamic knowledge',
    plan: 'Weekly worship plan',
  } as Record<string, string>,
  modelErrors: {
    no_key: 'The model key is not set on the server',
    quota: 'The model usage limit is used up',
    unavailable: 'The model is not available right now',
    auth: 'The model key was rejected',
    model: 'The model name does not exist',
    timeout: 'The model took longer than allowed',
    empty: 'The model returned an empty reply',
    uncited: 'The answer named no source from the sources given',
    unknown: 'Unknown error',
  } as Record<string, string>,
};

export function companionCopy(locale: Locale): Copy {
  return locale === 'en' ? en : ar;
}

export type CompanionCopy = Copy;

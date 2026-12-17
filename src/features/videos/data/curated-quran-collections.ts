import { QURAN_AYAH_TIMINGS } from "@/features/videos/services/quran-ayah-windows";
import { bundledQuranAudioUrl } from "@/features/videos/services/bundled-quran-audio";
/**
 * مجموعات آيات جاهزة لاختيار آية في استوديو الفيديو.
 *
 * The studio used to ask the operator for a surah number and an ayah number and
 * nothing else, so choosing a verse meant hunting outside the page. These are
 * curated short lists by situation, feeling, time and topic, each with a
 * recommended pick and a one-line reason, so the operator picks instead of
 * searching.
 *
 * Two rules hold this file honest:
 *  - A pick is a reference only. The ayah text always comes from the mushaf in
 *    the database (quran_ayahs) at load time and again at render time, so no
 *    verse text is copied or retyped here.
 *  - Every reference and every surah name is checked against
 *    content/mushaf/bundle.json by scripts/tests/quran-verse-collections.test.ts,
 *    which fails the build on a wrong ayah number, a wrong name, or a duplicate id.
 */

export type QuranCollectionGroupId = "situation" | "feeling" | "time" | "topic";

export type QuranCollectionGroup = {
  id: QuranCollectionGroupId;
  title: string;
  /** The question this group answers, in the operator's own words. */
  question: string;
};

export type QuranCollectionPick = {
  surahId: number;
  ayahNumber: number;
  /** Short editorial name for the verse when it has one people know. */
  label?: string;
  /** Why this verse answers this moment. One sentence, no promises. */
  reason: string;
  /** Exactly one pick per collection carries this, and it is the default. */
  recommended?: boolean;
};

export type QuranCollection = {
  id: string;
  group: QuranCollectionGroupId;
  /** «عند الضيق والكرب», «الصباح» — the shelf label the operator reads first. */
  title: string;
  /** Who this collection is for, so the operator can match a real request. */
  hint: string;
  /**
   * The words a person types when this is the moment they mean, in MSA and in
   * Egyptian Arabic. They are matched by src/features/videos/data/quran-collection-match.ts
   * and they are the only reason a typed situation can land on this shelf, so they
   * are written to be read: a person can look at this list and see why «قلقان على
   * ابني» reaches «القلق وعدم الطمأنينة», and change it if it reaches the wrong one.
   *
   * A keyword is matched, never a verse: the collection is the suggestion, and the
   * verse inside it is still a curated pick whose reference is checked against the
   * mushaf. Nothing here can put Quranic text into a video that a person did not choose.
   */
  keywords: readonly string[];
  picks: QuranCollectionPick[];
};

export const QURAN_COLLECTION_GROUPS: QuranCollectionGroup[] = [
  { id: "situation", title: "موقف", question: "ما الذي حدث؟" },
  { id: "feeling", title: "إحساس", question: "ما الذي تشعر به؟" },
  { id: "time", title: "زمن", question: "متى سيُنشر؟" },
  { id: "topic", title: "موضوع", question: "عن أي موضوع؟" },
];

/**
 * Surah names for the surahs used below. Kept next to the picks so the picker
 * can label a verse without loading the 1.6 MB mushaf bundle into the browser.
 * The contract test compares every entry with content/mushaf/bundle.json.
 */
export const QURAN_COLLECTION_SURAH_NAMES: Record<number, string> = {
  2: "البقرة",
  3: "آل عمران",
  4: "النساء",
  8: "الأنفال",
  9: "التوبة",
  11: "هود",
  12: "يوسف",
  13: "الرعد",
  14: "إبراهيم",
  16: "النحل",
  17: "الإسراء",
  18: "الكهف",
  20: "طه",
  21: "الأنبياء",
  25: "الفرقان",
  26: "الشعراء",
  29: "العنكبوت",
  30: "الروم",
  31: "لقمان",
  32: "السجدة",
  39: "الزمر",
  40: "غافر",
  41: "فصلت",
  42: "الشورى",
  50: "ق",
  55: "الرحمن",
  57: "الحديد",
  62: "الجمعة",
  65: "الطلاق",
  93: "الضحى",
  94: "الشرح",
  112: "الإخلاص",
  90: "البلد",
  97: "القدر",
  73: "المزمل",
  33: "الأحزاب",
  59: "الحشر",
  44: "الدخان",
};

export const QURAN_COLLECTIONS: QuranCollection[] = [
  // ── موقف ────────────────────────────────────────────────────────────────
  {
    id: "situation-hardship",
    group: "situation",
    title: "عند الضيق والكرب",
    hint: "لمن يمر بضغط لا يرى له مخرجًا.",
    keywords: ["ضيق", "كرب", "هم", "غم", "ضغط", "مخرج", "مشكلة", "مشاكل", "أزمة", "ضايق", "مضايق", "زنقة", "مأزق", "ورطة", "مسدود", "كتمة", "اختناق", "مفيش حل", "الدنيا ضايقة", "مخنوق", "قافل", "مش لاقي حل", "مكروب", "حاجة تقفل"],
    picks: [
      {
        surahId: 94,
        ayahNumber: 5,
        reason: "الآية تجعل اليسر مقرونًا بالعسر نفسه، فتقلب نظر المتعب من حجم المشكلة إلى وعد الله بعدها.",
        recommended: true,
      },
      {
        surahId: 65,
        ayahNumber: 3,
        reason: "تنقل الحل من الحساب البشري إلى التوكل، وتربط الضيق بسعة رزق الله وقدرته.",
      },
      {
        surahId: 2,
        ayahNumber: 286,
        reason: "تقرر أن التكليف بقدر الوسع، وتنتهي بدعاء العفو والرحمة، فتصلح لختام فيديو عن الإنهاك.",
      },
    ],
  },
  {
    id: "situation-fear",
    group: "situation",
    title: "عند الخوف",
    hint: "لمن يخاف من نتيجة أو من قادم لا يعرفه.",
    keywords: ["خوف", "خايف", "خايفة", "رعب", "فزع", "تهديد", "خطر", "مجهول", "مرعوب", "خايف من بكرة", "خايف على", "خوف من المستقبل", "نتيجة مش مضمونة", "قلقان من"],
    picks: [
      {
        surahId: 3,
        ayahNumber: 173,
        reason: "جواب الصحابة عن التخويف كان كلمة واحدة: حسبنا الله ونعم الوكيل، فتصلح كافتتاحية قصيرة قوية.",
        recommended: true,
      },
      {
        surahId: 41,
        ayahNumber: 30,
        reason: "تربط الثبات على «ربنا الله» بزوال الخوف والحزن، وهي مناسبة لفيديو تأملي هادئ.",
      },
      {
        surahId: 8,
        ayahNumber: 10,
        reason: "تضع الطمأنينة في موضعها: النصر من عند الله لا من كثرة العدد.",
      },
    ],
  },
  {
    id: "situation-sadness",
    group: "situation",
    title: "عند الحزن والفقد",
    hint: "لمن فقد شيئًا أو شخصًا، أو يمر بحزن لا يجد له تفسيرًا.",
    keywords: ["حزن", "حزين", "حزينة", "زعل", "زعلان", "فقد", "فقدت", "فقدان", "موت", "وفاة", "مات", "فراق", "بكاء", "دموع", "انكسار", "مكسور", "مبكي", "زعلان قوي"],
    picks: [
      {
        surahId: 9,
        ayahNumber: 40,
        reason: "«لا تحزن إن الله معنا» في أضيق موقف في السيرة، فتعطي الحزن موضعًا لا نهاية.",
        recommended: true,
      },
      {
        surahId: 3,
        ayahNumber: 139,
        reason: "نهي عن الوهن والحزن مع بيان العلو بالإيمان، وتصلح لمن يحتاج وقفة قصيرة مباشرة.",
      },
      {
        surahId: 12,
        ayahNumber: 86,
        reason: "تعليم أن الشكوى تكون إلى الله وحده، وهي أنسب لصوت هادئ وبطء في الإلقاء.",
      },
    ],
  },
  {
    id: "situation-illness",
    group: "situation",
    title: "عند المرض",
    hint: "لمن هو مريض أو يزور مريضًا.",
    keywords: ["مرض", "مريض", "مريضة", "علاج", "مستشفى", "عملية", "وجع", "ألم", "شفاء", "تعب صحي", "صحة", "زيارة مريض", "وجعان", "داخل المستشفى", "تعبان صحيا"],
    picks: [
      {
        surahId: 26,
        ayahNumber: 80,
        reason: "نسب الشفاء إلى الله صراحةً في أربع كلمات، وهي أقصر مدخل لفيديو دعاء للمريض.",
        recommended: true,
      },
      {
        surahId: 21,
        ayahNumber: 83,
        reason: "دعاء أيوب عليه السلام يجمع الاعتراف بالضر والثقة في رحمة الله، ويصلح لسرد أطول.",
      },
    ],
  },
  {
    id: "situation-sin",
    group: "situation",
    title: "بعد الذنب والندم",
    hint: "لمن عاد إلى ذنب ويظن أن الباب أُغلق.",
    keywords: ["ذنب", "معصية", "ندم", "نادم", "توبة", "أتوب", "غلط", "غلطة", "بعدت عن الله", "تقصير", "باب مغلق", "رجوع إلى الله", "عملت غلط", "تايب", "مش قادر أبص لنفسي"],
    picks: [
      {
        surahId: 39,
        ayahNumber: 53,
        reason: "نداء مباشر لمن أسرف على نفسه بالنهي عن القنوط، وهي أوضح آية في هذا الباب.",
        recommended: true,
      },
      {
        surahId: 4,
        ayahNumber: 110,
        reason: "تجعل الاستغفار بعد الذنب طريقًا إلى مغفرة موصوفة، وتصلح لختام عملي لا وعظي.",
      },
      {
        surahId: 25,
        ayahNumber: 70,
        reason: "فيها أن التوبة تبدّل السيئات حسنات، وهي من أقوى ما يُقال لمن يئس من نفسه.",
      },
    ],
  },
  {
    id: "situation-decision",
    group: "situation",
    title: "عند قرار تحتار فيه",
    hint: "لمن يقف أمام اختيار ولا يعرف أي طريق يسلك.",
    keywords: ["قرار", "اختيار", "حيرة", "محتار", "احتار", "أي طريق", "ماذا أفعل", "إيه أعمل", "استخارة", "تردد", "خيارين", "أختار", "أروح فين", "أختار إيه", "مش عارف أعمل إيه"],
    picks: [
      {
        surahId: 3,
        ayahNumber: 159,
        reason: "ترتيبها واضح: شاور ثم اعزم ثم توكل، فتصلح لفيديو عملي خطوة بخطوة.",
        recommended: true,
      },
      {
        surahId: 18,
        ayahNumber: 10,
        reason: "دعاء الفتية حين لم يجدوا مخرجًا: رحمة من عندك ورشدًا في الأمر.",
      },
      {
        surahId: 29,
        ayahNumber: 69,
        reason: "تربط الجهد في طاعة الله بالهداية إلى الطريق، وتناسب من يسأل: وماذا بعد أن أحاول؟",
      },
    ],
  },

  // ── إحساس ───────────────────────────────────────────────────────────────
  {
    id: "feeling-anxiety",
    group: "feeling",
    title: "القلق وعدم الطمأنينة",
    hint: "لقلب مضطرب لا يعرف من أين يبدأ الهدوء.",
    keywords: ["قلق", "قلقان", "قلقانة", "قلقان على", "توتر", "مضطرب", "طمأنينة", "راحة بال", "وسواس", "اضطراب", "متوتر", "مش مرتاح", "بال مش طايق", "حاسس بضيق"],
    picks: [
      {
        surahId: 13,
        ayahNumber: 28,
        reason: "تسمّي الدواء بالاسم: ذكر الله هو موضع الطمأنينة، وهي أنسب آية لافتتاحية الفيديو.",
        recommended: true,
      },
      {
        surahId: 2,
        ayahNumber: 152,
        reason: "مقابلة الذكر بالذكر تجعل العلاقة متبادلة، فتصلح لفيديو قصير جدًا.",
      },
    ],
  },
  {
    id: "feeling-loneliness",
    group: "feeling",
    title: "الوحدة",
    hint: "لمن يشعر أن لا أحد يسمعه.",
    keywords: ["وحدة", "وحيد", "لوحدي", "مفيش حد", "محدش بيسمعني", "عزلة", "غربة", "انطواء", "محدش معايا", "حاسس بوحدة", "مفيش حد فاهمني"],
    picks: [
      {
        surahId: 50,
        ayahNumber: 16,
        reason: "أقرب من حبل الوريد: صورة قريبة وملموسة تنقض الشعور بالوحدة في جملة واحدة.",
        recommended: true,
      },
      {
        surahId: 57,
        ayahNumber: 4,
        reason: "«وهو معكم أين ما كنتم» تصلح لخلفية هادئة ونص كبير على الشاشة.",
      },
    ],
  },
  {
    id: "feeling-gratitude",
    group: "feeling",
    title: "الامتنان والسعادة",
    hint: "لفيديو شكر بعد خير وصل، أو تذكير بنعمة قائمة.",
    keywords: ["امتنان", "شكر", "شكرًا", "سعادة", "فرح", "فرحان", "مبسوط", "نعمة", "فضل", "حمد", "نجاح", "تخرج", "خير وصل", "الحمد لله", "ربنا كرمني", "فرحان قوي"],
    picks: [
      {
        surahId: 14,
        ayahNumber: 7,
        reason: "ربط الشكر بالزيادة واضح ومباشر، ويصلح لسرد سريع بإيقاع صاعد.",
        recommended: true,
      },
      {
        surahId: 16,
        ayahNumber: 97,
        reason: "تجعل الحياة الطيبة نتيجة العمل الصالح، وهي مناسبة لفيديو أمل لا احتفال.",
      },
    ],
  },
  {
    id: "feeling-exhaustion",
    group: "feeling",
    title: "التعب والإنهاك",
    hint: "لمن أنهكه يومه أو سنة كاملة.",
    keywords: ["تعب", "تعبان", "إنهاك", "إرهاق", "مرهق", "مجهد", "مش قادر", "ضغط شغل", "سهر", "يوم طويل", "احتراق", "مهدود", "خلاص تعبت", "مش قادر أكمل"],
    picks: [
      {
        surahId: 2,
        ayahNumber: 286,
        reason: "لا يكلّف نفسًا إلا وسعها: تخفيف مباشر يصلح لصوت منخفض وإيقاع بطيء.",
        recommended: true,
      },
      {
        surahId: 2,
        ayahNumber: 45,
        reason: "الاستعانة بالصبر والصلاة علاج عملي للتعب، وتفتح خاتمة بخطوة واحدة.",
      },
    ],
  },
  {
    id: "feeling-hope",
    group: "feeling",
    title: "الرجاء والرجوع",
    hint: "لمن كاد يفقد الأمل ويحتاج بابًا مفتوحًا.",
    keywords: ["أمل", "رجاء", "يأس", "يائس", "فقدان الأمل", "باب مفتوح", "بداية جديدة", "تفاؤل", "رجوع", "مش شايف أمل", "محتاج أبدأ من جديد", "أمل جديد"],
    picks: [
      {
        surahId: 12,
        ayahNumber: 87,
        reason: "نهي صريح عن اليأس من روح الله، وتصلح لختام فيه دفع للأمام لا وعظ.",
        recommended: true,
      },
      {
        surahId: 93,
        ayahNumber: 5,
        reason: "«ولسوف يعطيك ربك فترضى» وعد يرفع النبرة في آخر ثانيتين.",
      },
    ],
  },

  // ── زمن ─────────────────────────────────────────────────────────────────
  {
    id: "time-morning",
    group: "time",
    title: "الصباح",
    hint: "فيديو يفتح يوم المتابع قبل أن يبدأ.",
    keywords: ["صباح", "الصبح", "أول اليوم", "بداية اليوم", "بكرة الصبح", "أول ما أصحى", "صباح الخير"],
    picks: [
      {
        surahId: 30,
        ayahNumber: 17,
        reason: "تسمّي وقت المساء والصباح صراحةً، فتربط الفيديو بساعة المشاهدة.",
        recommended: true,
      },
      {
        surahId: 3,
        ayahNumber: 190,
        reason: "آية التفكر في اختلاف الليل والنهار، وتناسب جمهورًا يحب التأمل الصباحي.",
      },
    ],
  },
  {
    id: "time-evening",
    group: "time",
    title: "المساء",
    hint: "فيديو إغلاق يوم وتهدئة قبل الليل.",
    keywords: ["مساء", "المغرب", "آخر اليوم", "قبل الليل", "غروب", "بعد المغرب", "مساء الخير", "بالعشية"],
    picks: [
      {
        surahId: 30,
        ayahNumber: 18,
        reason: "تكملة التسبيح في العشي والظهيرة، فتصلح كجزء ثانٍ من سلسلة الصباح والمساء.",
        recommended: true,
      },
      {
        surahId: 30,
        ayahNumber: 17,
        reason: "«حين تمسون» هي المفتاح الزمني للمساء، وتصلح لافتتاحية قصيرة جدًا.",
      },
    ],
  },
  {
    id: "time-night",
    group: "time",
    title: "الليل وقبل النوم",
    hint: "فيديو يُشاهد في آخر اليوم.",
    keywords: ["ليل", "قبل النوم", "النوم", "آخر الليل", "تهدئة", "قبل ما أنام", "مش قادر أنام", "السهرة"],
    picks: [
      {
        surahId: 32,
        ayahNumber: 16,
        reason: "تصف من يتركون المضاجع يدعون خوفًا وطمعًا، وهي صورة تناسب صوتًا خافتًا وإيقاعًا بطيئًا.",
        recommended: true,
      },
      {
        surahId: 17,
        ayahNumber: 79,
        reason: "أمر صريح بقيام الليل، وتصلح لفيديو تشجيعي لا تأملي.",
      },
      {
        surahId: 39,
        ayahNumber: 9,
        reason: "من يقنت آناء الليل: تصوير طويل لليل يعطي صانع الفيديو مساحة لقطات أوسع.",
      },
    ],
  },
  {
    id: "time-fajr",
    group: "time",
    title: "الفجر",
    hint: "فيديو يرافق أذان الفجر.",
    keywords: ["فجر", "أذان الفجر", "قبل الفجر", "صلاة الفجر", "سحور"],
    picks: [
      {
        surahId: 17,
        ayahNumber: 78,
        reason: "«إن قرآن الفجر كان مشهودًا» أقصر جملة تربط الفجر بالقرآن، وهي الأفضل لفيديو قصير جدًا.",
        recommended: true,
      },
      {
        surahId: 30,
        ayahNumber: 17,
        reason: "تذكر وقت التصبيح، وتصلح كبديل لو أردت آية أوسع من آية الفجر المباشرة.",
      },
    ],
  },
  {
    id: "time-friday",
    group: "time",
    title: "الجمعة",
    hint: "فيديو خميس مساءً أو جمعة صباحًا.",
    keywords: ["جمعة", "خطبة", "خميس", "صلاة الجمعة", "يوم الجمعة", "خطبة الجمعة"],
    picks: [
      {
        surahId: 62,
        ayahNumber: 9,
        reason: "آية الجمعة نفسها: نداء صريح بالسعي إلى ذكر الله وترك البيع، فتربط الفيديو بيومه.",
        recommended: true,
      },
    ],
  },
  {
    id: "time-ramadan",
    group: "time",
    title: "رمضان",
    hint: "محتوى موسمي قبل الشهر وخلاله.",
    keywords: ["رمضان", "صيام", "صوم", "إفطار", "تراويح", "العشر الأواخر", "ليلة القدر", "عيد الفطر", "صايم", "فاطر"],
    picks: [
      {
        surahId: 2,
        ayahNumber: 183,
        reason: "يوم 1 من الشهر: الصيام مش جوع بس. إيه اللي بيتغير جواك في التلاتين يوم؟",
        recommended: true,
      },
      {
        surahId: 2,
        ayahNumber: 185,
        reason: "يوم 2 من الشهر: القرآن نزل في الشهر ده. طب إنت هتقرأ منه قد إيه؟",
      },
      {
        surahId: 2,
        ayahNumber: 186,
        reason: "يوم 3 من الشهر: مش محتاج ترفع صوتك. هو سامعك قبل ما تتكلم.",
      },
      {
        surahId: 2,
        ayahNumber: 187,
        reason: "يوم 4 من الشهر: السحور بركة، والفرق بين الصيام والفطر خط واحد في السما.",
      },
      {
        surahId: 2,
        ayahNumber: 152,
        reason: "يوم 5 من الشهر: الذكر مش كلمات بتتقال. ده حبل بيرجعك كل ما تنسى.",
      },
      {
        surahId: 13,
        ayahNumber: 28,
        reason: "يوم 6 من الشهر: القلق اللي جواك مش هيسكنه غير حاجة واحدة.",
      },
      {
        surahId: 39,
        ayahNumber: 53,
        reason: "يوم 7 من الشهر: مهما بعدت، الباب اللي بترجع منه مفتوح.",
      },
      {
        surahId: 40,
        ayahNumber: 60,
        reason: "يوم 8 من الشهر: الدعاء مش آخر حل. ده أول باب.",
      },
      {
        surahId: 25,
        ayahNumber: 70,
        reason: "يوم 9 من الشهر: اللي رجع بصدق مبيخسرش اللي فات، بيتبدل له.",
      },
      {
        surahId: 3,
        ayahNumber: 133,
        reason: "يوم 10 من الشهر: عشر أيام عدّت. السرعة هنا مش في الكلام.",
      },
      {
        surahId: 2,
        ayahNumber: 261,
        reason: "يوم 11 من الشهر: اللي بتديه مش بينقص، بيتبارك.",
      },
      {
        surahId: 90,
        ayahNumber: 14,
        reason: "يوم 12 من الشهر: الفطار اللي بتفطر بيه غيرك، هو اللي يفرق.",
      },
      {
        surahId: 3,
        ayahNumber: 134,
        reason: "يوم 13 من الشهر: أقوى حاجة في الصيام إنك تسكت وإنت قادر تتكلم.",
      },
      {
        surahId: 41,
        ayahNumber: 34,
        reason: "يوم 14 من الشهر: اللي بيقابلك بوحشية، رد عليه بحاجة أحسن منها.",
      },
      {
        surahId: 2,
        ayahNumber: 184,
        reason: "يوم 15 من الشهر: خلصت نص الشهر. راجع نفسك قبل ما يخلص كله.",
      },
      {
        surahId: 94,
        ayahNumber: 5,
        reason: "يوم 16 من الشهر: الصعوبة مش نهاية الحكاية.",
      },
      {
        surahId: 65,
        ayahNumber: 3,
        reason: "يوم 17 من الشهر: خد بالأسباب، وسيب النتيجة للي مش بيسيب.",
      },
      {
        surahId: 2,
        ayahNumber: 45,
        reason: "يوم 18 من الشهر: حاجتين بس بيعينوا على اللي إنت فيه.",
      },
      {
        surahId: 29,
        ayahNumber: 45,
        reason: "يوم 19 من الشهر: الصلاة مش طقس. دي اللي بتمنعك.",
      },
      {
        surahId: 97,
        ayahNumber: 1,
        reason: "يوم 20 من الشهر: أعظم عشر ليالي في السنة بدأت.",
      },
      {
        surahId: 97,
        ayahNumber: 3,
        reason: "يوم 21 من الشهر: ليلة واحدة تساوي ألف شهر. مش عارف هي أنهي ليلة.",
      },
      {
        surahId: 97,
        ayahNumber: 5,
        reason: "يوم 22 من الشهر: من أول الليل لحد الفجر، سلام.",
      },
      {
        surahId: 4,
        ayahNumber: 110,
        reason: "يوم 23 من الشهر: أبسط دعاء في أعظم ليلة.",
      },
      {
        surahId: 73,
        ayahNumber: 20,
        reason: "يوم 24 من الشهر: الليل ساكت، وإنت لسه صاحي لله.",
      },
      {
        surahId: 33,
        ayahNumber: 41,
        reason: "يوم 25 من الشهر: ذكر كتير، مش ذكر ساعة.",
      },
      {
        surahId: 59,
        ayahNumber: 9,
        reason: "يوم 26 من الشهر: الإيثار إنك تحتاج وتدي.",
      },
      {
        surahId: 44,
        ayahNumber: 3,
        reason: "يوم 27 من الشهر: أرجى ليلة، وأكتر ليلة بيغلط فيها الناس بالاحتفال بدل القيام.",
      },
      {
        surahId: 18,
        ayahNumber: 23,
        reason: "يوم 28 من الشهر: الشهر بيخلص، والنية لسه ممكن تبدأ دلوقتي.",
      },
      {
        surahId: 2,
        ayahNumber: 110,
        reason: "يوم 29 من الشهر: فلوس بتطهر، مش بتقل.",
      },
      {
        surahId: 41,
        ayahNumber: 30,
        reason: "يوم 30 من الشهر: السؤال مش إنت صمت قد إيه، السؤال إنت هتفضل مين بعدين.",
      },
    ],
  },

  // ── موضوع ───────────────────────────────────────────────────────────────
  {
    id: "topic-rizq",
    group: "topic",
    title: "الرزق والتوكل",
    hint: "لفيديو عن العمل والسعي والرزق.",
    keywords: ["رزق", "توكل", "عمل", "شغل", "وظيفة", "سعي", "فلوس", "بركة", "كسب", "حلال", "تجارة", "استثمار", "مفيش شغل", "قعدة البيت", "الشغل وقف"],
    picks: [
      {
        surahId: 65,
        ayahNumber: 3,
        reason: "رزق من حيث لا يحتسب مع توكّل يجعل الله حسبه: أرجح آية لموضوع الرزق بلا وعود دنيوية.",
        recommended: true,
      },
      {
        surahId: 11,
        ayahNumber: 6,
        reason: "تربط الرزق بالخلق كله، فتصلح لخلفية واسعة ولغة أهدأ.",
      },
    ],
  },
  {
    id: "topic-patience",
    group: "topic",
    title: "الصبر",
    hint: "فيديو تعليمي عن معنى الصبر لا عن مكسبه فقط.",
    keywords: ["صبر", "صابر", "اصبر", "احتساب", "صبر جميل", "تحمل", "صبري خلص", "مش قادر أستحمل"],
    picks: [
      {
        surahId: 2,
        ayahNumber: 153,
        reason: "الأمر بالاستعانة بالصبر والصلاة مع «إن الله مع الصابرين» يصلح كإطار للفيديو كله.",
        recommended: true,
      },
      {
        surahId: 3,
        ayahNumber: 147,
        reason: "دعاء يجمع الاستغفار وطلب الثبات، ويصلح لختام عملي.",
      },
      {
        surahId: 2,
        ayahNumber: 45,
        reason: "الاستعانة بالصبر والصلاة، وهي مناسبة لمن يبدأ السلسلة بآية قصيرة.",
      },
    ],
  },
  {
    id: "topic-dua",
    group: "topic",
    title: "الدعاء والقرب",
    hint: "فيديو يعلم كيف يدعو، لا ماذا يقول فقط.",
    keywords: ["دعاء", "أدعية", "قرب", "مناجاة", "ذكر", "تسبيح", "سبحة", "أدعي", "دعوة", "بقرب من ربنا"],
    picks: [
      {
        surahId: 2,
        ayahNumber: 186,
        reason: "القرب والإجابة في آية واحدة، وهي أنسب مدخل لفيديو عن الدعاء.",
        recommended: true,
      },
      {
        surahId: 40,
        ayahNumber: 60,
        reason: "أمر مباشر بالدعاء مع وعد بالإجابة، وتصلح كخاتمة تحريضية.",
      },
    ],
  },
  {
    id: "topic-parents",
    group: "topic",
    title: "بر الوالدين",
    hint: "محتوى عائلي ومواسم زيارة الأهل.",
    keywords: ["والدين", "أمي", "أبي", "بر", "أم", "أب", "عائلة", "أسرة", "صلة الرحم", "زيارة الأهل", "أهلي", "أبويا", "الوالدين"],
    picks: [
      {
        surahId: 17,
        ayahNumber: 23,
        reason: "قرنت العبادة بالإحسان إلى الوالدين ونهت حتى عن «أف»، وهي أوضح آية للموضوع.",
        recommended: true,
      },
      {
        surahId: 31,
        ayahNumber: 14,
        reason: "تذكر تعب الأم حملًا وفصالًا وتأمر بالشكر، فتصلح لسرد مؤثر أطول.",
      },
    ],
  },
  {
    id: "topic-justice",
    group: "topic",
    title: "العدل والإحسان",
    hint: "فيديو قيمي أو مناسباتي عن التعامل بين الناس.",
    keywords: ["عدل", "ظلم", "إحسان", "حقوق", "تعامل", "إنصاف", "ميزان", "ظالم", "مظلوم", "حقي ضايع"],
    picks: [
      {
        surahId: 16,
        ayahNumber: 90,
        reason: "أمر جامع بالعدل والإحسان وصلة الرحم ونهي عن الفحشاء والمنكر، فتصلح كإطار عام.",
        recommended: true,
      },
      {
        surahId: 4,
        ayahNumber: 58,
        reason: "الأمانات والحكم بالعدل: مناسبة لفيديو عن المسؤولية لا عن العلاقات فقط.",
      },
      {
        surahId: 55,
        ayahNumber: 60,
        reason: "سؤال قصير جدًا يصلح كخاتمة أو كنص على الشاشة وحده.",
      },
    ],
  },
  {
    id: "topic-knowledge",
    group: "topic",
    title: "العلم",
    hint: "محتوى تعليمي أو بداية عام دراسي.",
    keywords: ["علم", "تعلم", "دراسة", "مدرسة", "جامعة", "طالب", "معلم", "امتحان", "العام الدراسي", "معرفة", "مذاكرة", "امتحانات"],
    picks: [
      {
        surahId: 20,
        ayahNumber: 114,
        reason: "«وقل رب زدني علمًا» دعاء قصير لا يحتاج شرحًا، ويصلح لفيديو دقيقة واحدة.",
        recommended: true,
      },
      {
        surahId: 39,
        ayahNumber: 9,
        reason: "تساوي بين من يعلم ومن لا يعلم، فتصلح لفيديو تحفيزي أطول.",
      },
    ],
  },
  {
    id: "topic-forgiveness",
    group: "topic",
    title: "العفو والإصلاح",
    hint: "فيديو عن الخلافات داخل الأسرة أو العمل.",
    keywords: ["عفو", "مسامحة", "سامح", "إصلاح", "خلاف", "خلافات", "قطيعة", "صلح", "مقاطعة", "زعل بين", "أسامح", "سامحني", "قطع بعض"],
    picks: [
      {
        surahId: 42,
        ayahNumber: 40,
        reason: "تجعل أجر العفو على الله، فتنقل الموضوع من ضعف إلى اختيار.",
        recommended: true,
      },
      {
        surahId: 41,
        ayahNumber: 34,
        reason: "«ادفع بالتي هي أحسن» مع صورة العدو يصير وليًا: أقوى مشهد في الموضوع.",
      },
      {
        surahId: 2,
        ayahNumber: 263,
        reason: "كلمة معروفة ومغفرة خير من صدقة يتبعها أذى، وتصلح لختام هادئ.",
      },
    ],
  },
  {
    id: "topic-tawhid",
    group: "topic",
    title: "التوحيد",
    hint: "أساس يُعاد تقديمه كل فترة.",
    keywords: ["توحيد", "عقيدة", "إيمان", "شرك", "أساس", "عبودية", "أساس الدين"],
    picks: [
      {
        surahId: 112,
        ayahNumber: 1,
        reason: "أقصر تعريف بالله في المصحف، ويصلح لفيديو لا يتجاوز 15 ثانية.",
        recommended: true,
      },
      {
        surahId: 2,
        ayahNumber: 255,
        reason: "آية الكرسي تعطي مساحة كاملة لفيديو طويل بصوت بطيء ولقطات واسعة.",
      },
    ],
  },
];

/**
 * The collections a picker may show: only verses whose surah has a bundled recitation.
 *
 * Measured on this list before the filter: 86 picks, 86 verses present in the store, and 82 of them
 * impossible to film because their surah has no recording. Offering them made the page look healthy and
 * failed one click later with a message blaming the verse. The filter is here, at the source of the list,
 * so every consumer inherits it rather than each one remembering to ask.
 *
 * A collection whose every pick is filtered out stays in the list with no picks, so a page can say in its
 * own words that this situation has nothing available yet instead of showing an empty box that looks broken.
 * A caller that puts one on a shelf has to handle "no pick": recommendedPick() answers null for it, which
 * is what the studio's picker failed to do on 2026-12-18.
 */
export function filmableQuranCollections(): QuranCollection[] {
  return QURAN_COLLECTIONS.map((collection) => ({
    ...collection,
    // A pick is offered only when we hold a recording AND the verse has a measured start and end in it.
    // Anything else would be an estimated cut, which this path refuses rather than guesses.
    // A pick is offered only when we hold the recording AND the verse has a measured start and end in it.
    // Either one alone promises a film the resolver cannot make: no file means nothing to cut, and no measured
    // boundary means the only way to cut would be to guess.
    picks: collection.picks.filter(
      (pick) =>
        bundledQuranAudioUrl(pick.surahId) !== null &&
        (QURAN_AYAH_TIMINGS.get(pick.surahId) ?? []).some((entry) => entry.ayahNumber === pick.ayahNumber),
    ),
  }));
}

/**
 * The shelves a group can actually put in front of an operator: filmable, and holding at least one verse to
 * offer. A shelf with no pick has no recommended verse, so drawing one on a grid means drawing a shelf that
 * cannot answer - which is how the studio's step 2 closed the whole video module.
 */
export function listQuranCollections(group: QuranCollectionGroupId): QuranCollection[] {
  return filmableQuranCollections().filter(
    (collection) => collection.group === group && !collectionHasNoFilmablePick(collection),
  );
}

/** True when every pick of this collection was filtered out for want of a recording. */
export function collectionHasNoFilmablePick(collection: QuranCollection): boolean {
  return collection.picks.length === 0;
}

/**
 * The verse a shelf recommends, or null when the shelf has none left after the filmable filter. Nullable on
 * purpose: the type used to promise a pick it could not always return, and the one caller that believed it
 * threw inside a render and closed the admin module.
 */
export function recommendedPick(collection: QuranCollection): QuranCollectionPick | null {
  return (
    collection.picks.find((pick) => pick.recommended) ?? collection.picks[0] ?? null
  );
}

export function quranCollectionAyahRef(pick: QuranCollectionPick): string {
  return `quran:${pick.surahId}:${pick.ayahNumber}`;
}

/** «البقرة ٢٨٦» — the label the picker and the request summary both show. */
/**
 * Ayah and surah numbers stay in Latin digits on purpose. Numbers in this product are
 * split by kind: quantities and dates are Arabic-Indic (`toLocaleString("ar-EG")`),
 * while references to scripture are Latin everywhere they appear, because a reader may
 * type or match them, and because the same label is published to YouTube. This was
 * decided on 2026-12-12; do not "fix" it to Arabic-Indic digits without asking.
 */
export function quranAyahLabel(pick: Pick<QuranCollectionPick, "surahId" | "ayahNumber">): string {
  const name = QURAN_COLLECTION_SURAH_NAMES[pick.surahId] ?? `السورة ${pick.surahId}`;
  return `${name} ${pick.ayahNumber}`;
}

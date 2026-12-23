// Static kids content library — full stories, quizzes, wudu steps, and duas.
// Used as fallback when the kids_content table is empty, and mirrored in
// supabase/migrations seed so DB and code stay in sync.

export type KidsQuizQuestion = {
  text: string;
  options: string[];
  correctAnswer: number;
  textEn?: string;
  optionsEn?: string[];
};

export type KidsMemoryPair = {
  id: string;
  situation: string;
  dhikr: string;
};

export type KidsWuduStep = {
  order: number;
  text: string;
};

export interface KidsItem {
  id: string;
  title_ar: string;
  title_en: string;
  slug: string;
  type:
    | "story"
    | "prayer"
    | "wudu"
    | "quiz"
    | "game"
    | "puzzle"
    | "coloring"
    | "matching"
    | "video"
    | "memorize";
  age_group: "3-5" | "6-8" | "9-12" | "13-15";
  content_ar?: string;
  content_en?: string;
  quiz_data?: { questions: KidsQuizQuestion[] };
  memory_pairs?: KidsMemoryPair[];
  wudu_steps?: KidsWuduStep[];
  wudu_after_dhikr?: string;
  featured_image_url?: string;
  video_url?: string;
  youtube_video_id?: string;
  facebook_share_enabled?: boolean;
  metadata?: {
    age_appropriate?: boolean;
    reward?: string;
    memorizationTarget?: string;
    durationDays?: number;
    dailyPlan?: string[];
    reviewPlan?: string[];
    activitySteps?: string[];
    familyPrompt?: string;
    value?: string;
    objective?: string;
    gameType?: string;
    category?: string;
    summary_ar?: string;
    safetyNote?: string;
    shareMessage?: string;
    likes?: number;
    shares?: number;
    gameId?: string;
    version?: number;
    difficulty?: "easy" | "normal" | "hard";
  };
}

type KidsLegacyRow = Partial<KidsItem> & {
  content_type?: string | null;
  age_min?: number | null;
  age_max?: number | null;
  summary_ar?: string | null;
  featured_image_url?: string | null;
  video_url?: string | null;
  quiz_data?: unknown;
  metadata?: KidsItem["metadata"] | null;
  published?: boolean | null;
  is_active?: boolean | null;
};

function ageRangeToGroup(ageMin?: number | null, ageMax?: number | null) {
  if (!ageMin && !ageMax) return undefined;
  const min = ageMin ?? ageMax ?? 6;
  const max = ageMax ?? ageMin ?? 8;

  if (max <= 5) return "3-5";
  if (min <= 8 && max <= 10) return "6-8";
  if (min <= 12 && max <= 12) return "9-12";
  return "13-15";
}

export function getKidsItemBySlug(slug: string): KidsItem | null {
  if (!slug || typeof slug !== "string") return null;
  return (
    kidsContent.find(item => item.slug.toLowerCase() === slug.toLowerCase()) ??
    null
  );
}

export function normalizeKidsContentRow(row: KidsLegacyRow): KidsItem | null {
  const titleAr = row.title_ar?.trim();
  const slug = row.slug?.trim();
  if (!titleAr || !slug) return null;
  if (row.published === false || row.is_active === false) return null;

  const type = (row.content_type ?? row.type ?? "story") as KidsItem["type"];
  const ageGroup =
    row.age_group ?? ageRangeToGroup(row.age_min, row.age_max) ?? "6-8";

  return {
    id: row.id ?? slug,
    title_ar: titleAr,
    title_en: row.title_en?.trim() || titleAr,
    slug,
    type,
    age_group: ageGroup as KidsItem["age_group"],
    content_ar: row.content_ar ?? row.summary_ar ?? undefined,
    content_en:
      typeof (row as Record<string, unknown>).content_en === "string"
        ? String((row as Record<string, unknown>).content_en)
        : undefined,
    quiz_data: row.quiz_data as KidsItem["quiz_data"],
    featured_image_url: row.featured_image_url ?? undefined,
    video_url: row.video_url ?? undefined,
    metadata: row.metadata ?? undefined,
  };
}

/**
 * Recorded approval for the bundled stories below.
 *
 * Every bundled story carries `metadata.age_appropriate: true`, and that flag is this record,
 * not a default: the owner reviewed the bundled stories and approved them for the age groups
 * they are labelled with on 2026-12-22, in answer to the question of whether the saved copies
 * should be marked suitable. It lives as data beside the content it covers so the next reader
 * can find who approved it and when rather than inferring that a story is safe because it is
 * in the file - and so the test can assert the record itself instead of a comment about it.
 *
 * The gate is unchanged and this record does not loosen it: a story with no `age_appropriate`
 * flag is still refused, including one added after this line. This records one approval; it is
 * not a rule that stories pass.
 */
export const KIDS_BUNDLED_STORY_APPROVAL = {
  approvedOn: "2026-12-22",
  source: "telegram-message-223348354",
} as const;

export const kidsContent: KidsItem[] = [
  // ------------------------------------------------------------------
  // Stories — قصص الأنبياء للأطفال
  //
  // Every story below carries metadata.age_appropriate: true under the approval recorded in
  // KIDS_BUNDLED_STORY_APPROVAL above.
  // ------------------------------------------------------------------
  {
    id: "story-ibrahim",
    title_ar: "قصة سيدنا إبراهيم عليه السلام",
    title_en: "Prophet Ibrahim Story",
    slug: "story-ibrahim",
    type: "story",
    metadata: { age_appropriate: true },
    age_group: "6-8",
    content_ar: `كان سيدنا إبراهيم عليه السلام يعيش في بلد يعبد أهلها الأصنام، وهي تماثيل من حجر لا تسمع ولا تتكلم ولا تنفع أحدًا.

فكّر إبراهيم عليه السلام: كيف يعبد الناس حجارة صنعوها بأيديهم؟ فقرر أن يبيّن لهم الحق.

ذات يوم، دخل إبراهيم إلى مكان الأصنام وكسّرها كلها إلا الصنم الكبير، وعلّق الفأس على كتفه.

فلما رأى القوم أصنامهم مكسورة غضبوا وسألوا: من فعل هذا؟ فقال إبراهيم: اسألوا كبيرهم! فعرف القوم أن الأصنام لا تتكلم ولا تدافع عن نفسها.

غضب الملك النمرود وأمر بإلقاء إبراهيم في نار عظيمة. لكن الله سبحانه وتعالى قال: "يَا نَارُ كُونِي بَرْدًا وَسَلَامًا عَلَى إِبْرَاهِيمَ" فصارت النار باردة ولم تؤذِ إبراهيم أبدًا!

الدرس المستفاد: الله يحمي من يؤمن به ويتوكل عليه، ولا نعبد إلا الله وحده.`,
  },
  {
    id: "story-yunus",
    title_ar: "قصة سيدنا يونس عليه السلام",
    title_en: "Prophet Yunus Story",
    slug: "story-yunus",
    type: "story",
    metadata: { age_appropriate: true },
    age_group: "6-8",
    content_ar: `أرسل الله سيدنا يونس عليه السلام إلى قومه ليدعوهم لعبادة الله، لكنهم لم يستمعوا إليه.

حزن يونس وغضب، فترك قومه وركب سفينة في البحر. وفي منتصف الرحلة هاجت الأمواج وكادت السفينة تغرق.

قرر الركاب تخفيف الحمولة بإلقاء أحدهم في البحر، فأجروا قرعة فوقعت على يونس، فألقوه في البحر.

فابتلعه حوت عظيم! وفي بطن الحوت، في الظلمات، نادى يونس ربه: "لَا إِلَٰهَ إِلَّا أَنتَ سُبْحَانَكَ إِنِّي كُنتُ مِنَ الظَّالِمِينَ".

فاستجاب الله له وأمر الحوت أن يخرجه إلى الشاطئ سالمًا. وعاد يونس إلى قومه فوجدهم قد آمنوا بالله جميعًا!

الدرس المستفاد: مهما كان الضيق شديدًا، الدعاء والاستغفار ينجيان المؤمن بإذن الله.`,
  },
  {
    id: "story-musa",
    title_ar: "قصة سيدنا موسى عليه السلام",
    title_en: "Prophet Musa Story",
    slug: "story-musa",
    type: "story",
    metadata: { age_appropriate: true },
    age_group: "9-12",
    content_ar: `وُلد سيدنا موسى عليه السلام في زمن فرعون الظالم الذي كان يقتل كل مولود ذكر من بني إسرائيل.

أوحى الله لأم موسى أن تضعه في صندوق وتلقيه في النهر. فحمله النهر إلى قصر فرعون نفسه! وربّته زوجة فرعون كابنها.

كبر موسى وأصبح قويًا، ثم اصطفاه الله نبيًا وكلّمه مباشرة عند جبل الطور، وأعطاه معجزات عظيمة: العصا التي تتحول لثعبان، ويده تخرج بيضاء مضيئة.

ذهب موسى إلى فرعون يدعوه لعبادة الله، لكن فرعون تكبّر وقال: أنا ربكم الأعلى! فطارده موسى وقومه حتى وصلوا للبحر.

ضرب موسى البحر بعصاه فانشق البحر إلى طريقين عظيمين! فعبر موسى وقومه، ولما دخل فرعون وجنوده أطبق الله عليهم البحر.

الدرس المستفاد: الله ينصر المؤمنين الصابرين مهما كان عدوهم قويًا.`,
  },
  {
    id: "story-nuh",
    title_ar: "قصة سيدنا نوح والسفينة",
    title_en: "Prophet Nuh and the Ark",
    slug: "story-nuh",
    type: "story",
    metadata: { age_appropriate: true },
    age_group: "6-8",
    content_ar: `دعا سيدنا نوح عليه السلام قومه إلى عبادة الله 950 سنة كاملة! لكن أكثرهم لم يؤمنوا وسخروا منه.

أمر الله نوحًا أن يبني سفينة عظيمة. وبينما هو يبنيها، كان الكفار يمرون عليه ويضحكون: تبني سفينة في الصحراء؟!

لما اكتمل بناء السفينة، أمر الله نوحًا أن يحمل فيها المؤمنين، ومن كل حيوان زوجين اثنين.

ثم أمطرت السماء مطرًا غزيرًا وتفجرت الأرض عيونًا، وارتفع الماء حتى غطى كل شيء. ونجّى الله نوحًا ومن معه في السفينة.

الدرس المستفاد: الصبر على الدعوة إلى الخير، والنجاة تكون بطاعة الله.`,
  },
  {
    id: "story-muhammad-childhood",
    title_ar: "طفولة النبي محمد ﷺ",
    title_en: "Prophet Muhammad Childhood",
    slug: "story-muhammad-childhood",
    type: "story",
    metadata: { age_appropriate: true },
    age_group: "9-12",
    content_ar: `وُلد النبي محمد ﷺ في مكة في عام الفيل، وكان يتيمًا؛ فقد توفي والده عبد الله قبل ولادته.

أرضعته السيدة حليمة السعدية في البادية، وعاش عندها سنوات جميلة دخلت البركة فيها بيتها.

توفيت أمه آمنة وهو في السادسة، فكفله جده عبد المطلب الذي أحبه حبًا شديدًا. ثم توفي جده فكفله عمه أبو طالب.

كان محمد ﷺ منذ صغره صادقًا أمينًا، حتى لقّبه أهل مكة بـ"الصادق الأمين". وكان يرعى الأغنام ويساعد أهله.

لما بلغ الأربعين من عمره، نزل عليه الوحي في غار حراء، وبدأت رسالة الإسلام العظيمة.

الدرس المستفاد: الصدق والأمانة أساس شخصية المسلم منذ الصغر.`,
  },

  // ------------------------------------------------------------------
  // Duas — أدعية للأطفال
  // ------------------------------------------------------------------
  {
    id: "prayer-before-sleep",
    title_ar: "دعاء النوم للأطفال",
    title_en: "Bedtime Dua",
    slug: "prayer-before-sleep",
    type: "prayer",
    age_group: "3-5",
    content_ar: `قبل أن تنام، قل هذا الدعاء الجميل:

"بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا"

ومعناه: يا الله، باسمك أنام وأستيقظ.

ولا تنسَ أن:
- تنام على جانبك الأيمن
- تقرأ آية الكرسي
- تقرأ سورة الإخلاص والفلق والناس ثلاث مرات
- تنفض فراشك قبل النوم

وعندما تستيقظ في الصباح قل:
"الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ"`,
  },
  {
    id: "prayer-eating",
    title_ar: "دعاء الطعام",
    title_en: "Dua for Eating",
    slug: "prayer-eating",
    type: "prayer",
    age_group: "3-5",
    content_ar: `قبل أن تأكل قل:

"بِسْمِ اللَّهِ"

وإذا نسيت في الأول وتذكرت وأنت تأكل قل:
"بِسْمِ اللَّهِ أَوَّلَهُ وَآخِرَهُ"

وبعد أن تنتهي من الأكل قل:
"الْحَمْدُ لِلَّهِ الَّذِي أَطْعَمَنَا وَسَقَانَا وَجَعَلَنَا مُسْلِمِينَ"

آداب الطعام:
- كُل بيدك اليمنى
- كُل مما يليك (أمامك)
- لا تعب الطعام أبدًا
- اشكر الله على النعمة`,
  },
  {
    id: "prayer-home",
    title_ar: "دعاء دخول البيت والخروج منه",
    title_en: "Dua for Entering and Leaving Home",
    slug: "prayer-home",
    type: "prayer",
    age_group: "6-8",
    content_ar: `عند دخول البيت قل:

"بِسْمِ اللَّهِ وَلَجْنَا، وَبِسْمِ اللَّهِ خَرَجْنَا، وَعَلَى اللَّهِ رَبِّنَا تَوَكَّلْنَا"

ثم سلّم على أهل بيتك: السلام عليكم ورحمة الله وبركاته.

وعند الخروج من البيت قل:

"بِسْمِ اللَّهِ، تَوَكَّلْتُ عَلَى اللَّهِ، وَلَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ"

من قال هذا الدعاء عند خروجه يحفظه الله في يومه كله.`,
  },

  // ------------------------------------------------------------------
  // Wudu — تعليم الوضوء
  // ------------------------------------------------------------------
  {
    id: "wudu-steps",
    title_ar: "خطوات الوضوء",
    title_en: "Wudu Steps",
    slug: "wudu-steps",
    type: "wudu",
    age_group: "6-8",
    wudu_steps: [
      {
        order: 1,
        text: "النية: انوِ في قلبك أنك تتوضأ لله، وقل: بِسْمِ اللَّهِ",
      },
      { order: 2, text: "غسل اليدين: اغسل يديك ثلاث مرات حتى الرسغين" },
      { order: 3, text: "المضمضة: ضع الماء في فمك وحرّكه ثم أخرجه، ثلاث مرات" },
      { order: 4, text: "الاستنشاق: استنشق الماء بأنفك ثم أخرجه، ثلاث مرات" },
      {
        order: 5,
        text: "غسل الوجه: اغسل وجهك كله ثلاث مرات، من أعلى الجبهة إلى الذقن",
      },
      {
        order: 6,
        text: "غسل اليدين إلى المرفقين: اغسل يدك اليمنى ثم اليسرى مع المرفق، ثلاث مرات",
      },
      { order: 7, text: "مسح الرأس: امسح رأسك بيديك المبللتين مرة واحدة" },
      { order: 8, text: "مسح الأذنين: امسح داخل أذنيك وخلفهما مرة واحدة" },
      {
        order: 9,
        text: "غسل القدمين: اغسل قدمك اليمنى ثم اليسرى مع الكعبين، ثلاث مرات",
      },
    ],
    wudu_after_dhikr:
      "أَشْهَدُ أَنْ لَا إِلَٰهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، وَأَشْهَدُ أَنَّ مُحَمَّدًا عَبْدُهُ وَرَسُولُهُ",
    content_ar: `تعال نتعلم الوضوء خطوة بخطوة:

1. النية: انوِ في قلبك أنك تتوضأ لله، وقل: بِسْمِ اللَّهِ

2. غسل اليدين: اغسل يديك ثلاث مرات حتى الرسغين

3. المضمضة: ضع الماء في فمك وحرّكه ثم أخرجه، ثلاث مرات

4. الاستنشاق: استنشق الماء بأنفك ثم أخرجه، ثلاث مرات

5. غسل الوجه: اغسل وجهك كله ثلاث مرات، من أعلى الجبهة إلى الذقن

6. غسل اليدين إلى المرفقين: اغسل يدك اليمنى ثم اليسرى مع المرفق، ثلاث مرات

7. مسح الرأس: امسح رأسك بيديك المبللتين مرة واحدة

8. مسح الأذنين: امسح داخل أذنيك وخلفهما مرة واحدة

9. غسل القدمين: اغسل قدمك اليمنى ثم اليسرى مع الكعبين، ثلاث مرات

وبعد الانتهاء قل:
"أَشْهَدُ أَنْ لَا إِلَٰهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، وَأَشْهَدُ أَنَّ مُحَمَّدًا عَبْدُهُ وَرَسُولُهُ"`,
  },
  {
    id: "salah-kids",
    title_ar: "كيف نصلي؟ تعليم الصلاة للأطفال",
    title_en: "How to Pray",
    slug: "salah-kids",
    type: "wudu",
    age_group: "6-8",
    content_ar: `الصلاة هي عمود الدين، وهي صلتنا بالله. تعال نتعلمها:

أولاً: تأكد أنك متوضئ وملابسك نظيفة، وقف باتجاه القبلة.

خطوات الصلاة:

1. تكبيرة الإحرام: ارفع يديك وقل "اللهُ أَكْبَر"

2. قراءة الفاتحة: ضع يدك اليمنى فوق اليسرى على صدرك واقرأ سورة الفاتحة ثم سورة قصيرة

3. الركوع: قل "الله أكبر" واركع وضع يديك على ركبتيك وقل: "سُبْحَانَ رَبِّيَ الْعَظِيمِ" ثلاث مرات

4. الرفع من الركوع: قم وقل: "سَمِعَ اللَّهُ لِمَنْ حَمِدَهُ، رَبَّنَا وَلَكَ الْحَمْدُ"

5. السجود: اسجد على جبهتك وأنفك ويديك وركبتيك وأطراف قدميك، وقل: "سُبْحَانَ رَبِّيَ الْأَعْلَى" ثلاث مرات

6. الجلوس بين السجدتين: اجلس وقل: "رَبِّ اغْفِرْ لِي"

7. السجدة الثانية: اسجد مرة أخرى مثل الأولى

هذه ركعة كاملة! الفجر ركعتان، والظهر والعصر والعشاء أربع ركعات، والمغرب ثلاث.

وفي نهاية الصلاة: اقرأ التشهد وسلّم يمينًا ويسارًا: "السَّلَامُ عَلَيْكُمْ وَرَحْمَةُ اللَّهِ"`,
  },

  // ------------------------------------------------------------------
  // Quizzes — اختبارات
  // ------------------------------------------------------------------
  {
    id: "quiz-pillars",
    title_ar: "اختبار أركان الإسلام",
    title_en: "Pillars of Islam Quiz",
    slug: "quiz-pillars",
    type: "quiz",
    age_group: "9-12",
    quiz_data: {
      questions: [
        {
          text: "كم عدد أركان الإسلام؟",
          options: ["ثلاثة", "أربعة", "خمسة", "ستة"],
          correctAnswer: 2,
        },
        {
          text: "ما هو الركن الأول من أركان الإسلام؟",
          options: ["الصلاة", "الشهادتان", "الصوم", "الزكاة"],
          correctAnswer: 1,
        },
        {
          text: "كم عدد الصلوات المفروضة في اليوم؟",
          options: ["ثلاث صلوات", "أربع صلوات", "خمس صلوات", "ست صلوات"],
          correctAnswer: 2,
        },
        {
          text: "في أي شهر يصوم المسلمون؟",
          options: ["شعبان", "رجب", "رمضان", "شوال"],
          correctAnswer: 2,
        },
        {
          text: "أين يذهب المسلمون لأداء فريضة الحج؟",
          options: ["المدينة المنورة", "مكة المكرمة", "القدس", "الطائف"],
          correctAnswer: 1,
        },
      ],
    },
  },
  {
    id: "quiz-prophets",
    title_ar: "اختبار قصص الأنبياء",
    title_en: "Prophets Stories Quiz",
    slug: "quiz-prophets",
    type: "quiz",
    age_group: "9-12",
    quiz_data: {
      questions: [
        {
          text: "من هو النبي الذي ابتلعه الحوت؟",
          options: [
            "نوح عليه السلام",
            "يونس عليه السلام",
            "موسى عليه السلام",
            "يوسف عليه السلام",
          ],
          correctAnswer: 1,
        },
        {
          text: "من هو النبي الذي بنى السفينة؟",
          options: [
            "إبراهيم عليه السلام",
            "موسى عليه السلام",
            "نوح عليه السلام",
            "عيسى عليه السلام",
          ],
          correctAnswer: 2,
        },
        {
          text: "من هو النبي الذي ألقاه قومه في النار فجعلها الله بردًا وسلامًا؟",
          options: [
            "إبراهيم عليه السلام",
            "إسماعيل عليه السلام",
            "يعقوب عليه السلام",
            "داود عليه السلام",
          ],
          correctAnswer: 0,
        },
        {
          text: "من هو النبي الذي انشق له البحر؟",
          options: [
            "هارون عليه السلام",
            "موسى عليه السلام",
            "سليمان عليه السلام",
            "زكريا عليه السلام",
          ],
          correctAnswer: 1,
        },
        {
          text: "ماذا كان لقب النبي محمد ﷺ قبل البعثة؟",
          options: ["الفاروق", "الصادق الأمين", "ذو النورين", "أسد الله"],
          correctAnswer: 1,
        },
      ],
    },
  },
  {
    id: "quiz-wudu",
    title_ar: "اختبار الوضوء والصلاة",
    title_en: "Wudu and Salah Quiz",
    slug: "quiz-wudu",
    type: "quiz",
    age_group: "6-8",
    quiz_data: {
      questions: [
        {
          text: "ماذا نقول قبل أن نبدأ الوضوء؟",
          options: ["الحمد لله", "بسم الله", "الله أكبر", "سبحان الله"],
          correctAnswer: 1,
        },
        {
          text: "كم مرة نغسل الوجه في الوضوء؟",
          options: ["مرة واحدة", "مرتين", "ثلاث مرات", "أربع مرات"],
          correctAnswer: 2,
        },
        {
          text: "ماذا نقول في الركوع؟",
          options: [
            "سبحان ربي الأعلى",
            "سبحان ربي العظيم",
            "رب اغفر لي",
            "الله أكبر",
          ],
          correctAnswer: 1,
        },
        {
          text: "كم عدد ركعات صلاة الفجر؟",
          options: ["ركعتان", "ثلاث ركعات", "أربع ركعات", "خمس ركعات"],
          correctAnswer: 0,
        },
      ],
    },
  },
  {
    id: "quiz-akhlaq",
    title_ar: "اختبار الأخلاق الإسلامية",
    title_en: "Islamic Manners Quiz",
    slug: "quiz-akhlaq",
    type: "quiz",
    age_group: "6-8",
    quiz_data: {
      questions: [
        {
          text: "ماذا نقول عندما نقابل صديقًا مسلمًا؟",
          options: ["صباح الخير", "السلام عليكم", "أهلاً", "مرحبًا"],
          correctAnswer: 1,
        },
        {
          text: "بأي يد نأكل الطعام؟",
          options: ["اليد اليسرى", "اليد اليمنى", "كلتا اليدين", "لا يهم"],
          correctAnswer: 1,
        },
        {
          text: "ماذا نقول عندما نعطس؟",
          options: ["سبحان الله", "الحمد لله", "الله أكبر", "أستغفر الله"],
          correctAnswer: 1,
        },
        {
          text: "ما هو حق الوالدين علينا؟",
          options: [
            "الطاعة والبر والإحسان",
            "إهمالهما",
            "رفع الصوت عليهما",
            "عدم مساعدتهما",
          ],
          correctAnswer: 0,
        },
      ],
    },
  },

  // ------------------------------------------------------------------
  // Learning — تعلم
  // ------------------------------------------------------------------
  {
    id: "names-of-allah-kids",
    title_ar: "أسماء الله الحسنى للأطفال",
    title_en: "Names of Allah for Kids",
    slug: "names-of-allah-kids",
    type: "story",
    metadata: { age_appropriate: true },
    age_group: "3-5",
    content_ar: `الله له أسماء جميلة كثيرة، تعال نتعلم بعضها:

الرَّحْمَن: الذي يرحم كل الناس والحيوانات
الرَّحِيم: الذي يرحم المؤمنين رحمة خاصة
الْخَالِق: الذي خلق كل شيء؛ السماء والأرض والشمس والقمر وأنا وأنت
الرَّزَّاق: الذي يعطينا الطعام والشراب وكل ما نحتاج
السَّمِيع: الذي يسمع كل شيء، حتى الهمس الصغير
الْبَصِير: الذي يرى كل شيء في كل مكان
الْغَفُور: الذي يسامحنا عندما نخطئ ونقول أستغفر الله
الْكَرِيم: الذي يعطي بلا حدود

عندما تدعو الله، نادِه بأسمائه الجميلة: يا رحمن ارحمني، يا رزاق ارزقني!`,
  },
  // ------------------------------------------------------------------
  // Inspiring Stories — قصص ملهمة
  // ------------------------------------------------------------------
  {
    id: "inspire-patience",
    title_ar: "قصة ملهمة: الصبر مفتاح الفرج",
    title_en: "Inspiring: Patience is Key",
    slug: "inspire-patience",
    type: "story",
    metadata: { age_appropriate: true },
    age_group: "9-12",
    content_ar: `كان يوسف الصغير يحب القراءة كثيراً، لكنه كان يعاني في الرياضيات. كان زملاؤه يستهزئون منه أحياناً لأنه بطيء في الحل.

لكن يوسف لم ييأس. كان كل يوم يجلس ساعة يتمرن على الأمثلة الصعبة، ويستعين بالله ويقول: "يا مسهّل صعّب علينا سهّل".

بعد ثلاثة أشهر من الصبر والمثابرة، دخل يوسف في مسابقة الرياضيات المدرسية وفاز بالمركز الأول!

قال يوسف لأصدقائه: "كنت أعرف أن الله لن يُضيّع تعبي. كل من صبر وعمل بجد، نصره الله."

تذكّر دائماً: "إِنَّ مَعَ الْعُسْرِ يُسْرًا" — مع كل صعوبة سهولة.`,
  },
  {
    id: "inspire-honesty",
    title_ar: "قصة ملهمة: الصدق ينجي",
    title_en: "Inspiring: Honesty Saves",
    slug: "inspire-honesty",
    type: "story",
    metadata: { age_appropriate: true },
    age_group: "6-8",
    content_ar: `وجدت سارة محفظة فيها نقود كثيرة في طريقها للمدرسة. أغرتها المحفظة كثيراً، لكنها تذكّرت حديث النبي ﷺ: "عليكم بالصدق فإن الصدق يهدي إلى البر".

أخذت سارة المحفظة إلى مدير المدرسة وسلّمتها له. وبعد يوم واحد، جاء صاحب المحفظة باكياً من الفرح، فكان فيها أجرة علاج والدته المريضة.

قال الرجل لسارة: "جزاك الله خيراً يا بنتي، أنقذتِ حياة أمي."

شعرت سارة بسعادة لا توصف في قلبها، أكبر بكثير من أي مال كان يمكن أن تأخذه.

الدرس: الصدق والأمانة تُرضي الله وتُسعد القلب.`,
  },
  {
    id: "inspire-helping",
    title_ar: "قصة ملهمة: مساعدة الآخرين",
    title_en: "Inspiring: Helping Others",
    slug: "inspire-helping",
    type: "story",
    metadata: { age_appropriate: true },
    age_group: "6-8",
    content_ar: `لاحظ أحمد أن جاره الشيخ الكبير يعاني في حمل أكياس التسوق كل أسبوع. فقرر أن يساعده كل يوم جمعة.

في البداية كان أحمد يتمنى اللعب مع أصدقائه بدلاً من المساعدة، لكنه تذكّر قول النبي ﷺ: "من كان في حاجة أخيه كان الله في حاجته".

مرّت أشهر، وذات يوم قال له الشيخ: "يا أحمد، دعوتك في صلاتي كل يوم. سألت الله أن يوفقك في دراستك وحياتك."

في نفس الأسبوع، حصل أحمد على أعلى درجة في الفصل في الامتحان!

الدرس: مساعدة الضعيف والكبير تجلب بركة الله في حياتك.`,
  },

  // ------------------------------------------------------------------
  // Videos — فيديوهات تعليمية (روابط يوتيوب)
  // ------------------------------------------------------------------
  {
    id: "video-prayer-learn",
    title_ar: "فيديو: تعلم الصلاة خطوة بخطوة",
    title_en: "Video: Learn Prayer Step by Step",
    slug: "video-prayer-learn",
    type: "video",
    age_group: "6-8",
    featured_image_url: "https://img.youtube.com/vi/RGgUMsVMuIE/hqdefault.jpg",
    video_url: "https://www.youtube.com/embed/RGgUMsVMuIE",
    content_ar: `https://www.youtube.com/embed/RGgUMsVMuIE`,
  },
  {
    id: "video-wudu-learn",
    title_ar: "فيديو: كيف تتوضأ بشكل صحيح",
    title_en: "Video: How to Perform Wudu",
    slug: "video-wudu-learn",
    type: "video",
    age_group: "6-8",
    featured_image_url: "https://img.youtube.com/vi/t3zjZJ9NJSY/hqdefault.jpg",
    video_url: "https://www.youtube.com/embed/t3zjZJ9NJSY",
    content_ar: `https://www.youtube.com/embed/t3zjZJ9NJSY`,
  },
  {
    id: "video-quran-basics",
    title_ar: "فيديو: تعلم أساسيات القرآن للأطفال",
    title_en: "Video: Quran Basics for Kids",
    slug: "video-quran-basics",
    type: "video",
    age_group: "9-12",
    featured_image_url: "https://img.youtube.com/vi/fZGaJeIBfFk/hqdefault.jpg",
    video_url: "https://www.youtube.com/embed/fZGaJeIBfFk",
    content_ar: `https://www.youtube.com/embed/fZGaJeIBfFk`,
  },

  // ------------------------------------------------------------------
  // Religious foundations — الأسس الدينية
  // ------------------------------------------------------------------
  {
    id: "faith-pillars",
    title_ar: "أركان الإيمان الستة",
    title_en: "Six Pillars of Faith",
    slug: "faith-pillars",
    type: "story",
    metadata: { age_appropriate: true },
    age_group: "9-12",
    content_ar: `الإيمان ستة أركان، تعال نتعلمها:

1. الإيمان بالله
الله واحد لا شريك له، خالق كل شيء، يستحق وحده العبادة.

2. الإيمان بالملائكة
مخلوقات من نور تطيع الله دائماً، منهم جبريل وميكائيل وإسرافيل.

3. الإيمان بالكتب السماوية
أنزل الله: التوراة على موسى، الإنجيل على عيسى، الزبور على داود، والقرآن على محمد ﷺ.

4. الإيمان بالرسل
أرسل الله أنبياء لهداية البشر، أولهم آدم وآخرهم محمد ﷺ.

5. الإيمان باليوم الآخر
يوم القيامة حين يُحاسب الله كل إنسان على أعماله.

6. الإيمان بالقدر
كل شيء يجري بعلم الله وإرادته، الخير والشر قدّره الله.

احفظ هذه الأركان الستة جيداً، فهي أساس دينك!`,
  },
  {
    id: "islam-pillars",
    title_ar: "أركان الإسلام الخمسة",
    title_en: "Five Pillars of Islam",
    slug: "islam-pillars",
    type: "story",
    metadata: { age_appropriate: true },
    age_group: "6-8",
    content_ar: `الإسلام بُني على خمسة أركان:

1. الشهادتان
"أشهد أن لا إله إلا الله وأن محمداً رسول الله"
هذه الكلمة هي مفتاح الإسلام!

2. الصلاة
خمس صلوات في اليوم والليلة: الفجر، الظهر، العصر، المغرب، العشاء.

3. الزكاة
إعطاء جزء من المال للفقراء — تُطهّر المال وتزيده بركة.

4. الصوم
صيام شهر رمضان المبارك كل سنة.

5. الحج
زيارة بيت الله في مكة المكرمة مرة واحدة في العمر لمن استطاع.

هذه الأركان هي بناء الإسلام، كل ركن يُقوّي الآخر!`,
  },

  // ------------------------------------------------------------------
  // Memorization plans for kids — خطط الحفظ
  // ------------------------------------------------------------------
  {
    id: "memorize-fatiha",
    title_ar: "خطة حفظ سورة الفاتحة",
    title_en: "Memorize Al-Fatiha Plan",
    slug: "memorize-fatiha",
    type: "memorize",
    age_group: "3-5",
    content_ar: `سورة الفاتحة هي أم القرآن، نقرأها في كل ركعة من الصلاة!

خطة الحفظ في 3 أيام:

اليوم الأول: احفظ الآيات 1-3
"بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ"
"الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ"
"الرَّحْمَٰنِ الرَّحِيمِ"

كرر كل آية 10 مرات، ثم اربطها معاً 5 مرات.

اليوم الثاني: احفظ الآيات 4-5
"مَالِكِ يَوْمِ الدِّينِ"
"إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ"

اليوم الثالث: احفظ الآيات 6-7
"اهْدِنَا الصِّرَاطَ الْمُسْتَقِيمَ"
"صِرَاطَ الَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ الْمَغْضُوبِ عَلَيْهِمْ وَلَا الضَّالِّينَ"

بعد كل يوم راجع ما حفظته من البداية. والآن أنت تعرف الفاتحة كاملة!`,
  },
  {
    id: "memorize-ikhlas-falaq-nas",
    title_ar: "خطة حفظ المعوذات والإخلاص",
    title_en: "Memorize Last 3 Surahs",
    slug: "memorize-ikhlas-falaq-nas",
    type: "memorize",
    age_group: "6-8",
    content_ar: `سور الإخلاص والفلق والناس نقرأها في الصلاة وقبل النوم، تعال نحفظها!

سورة الإخلاص (اليوم الأول):
"قُلْ هُوَ اللَّهُ أَحَدٌ — اللَّهُ الصَّمَدُ — لَمْ يَلِدْ وَلَمْ يُولَدْ — وَلَمْ يَكُن لَّهُ كُفُوًا أَحَدٌ"
كررها 20 مرة اليوم.

سورة الفلق (اليوم الثاني):
"قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ — مِن شَرِّ مَا خَلَقَ — وَمِن شَرِّ غَاسِقٍ إِذَا وَقَبَ — وَمِن شَرِّ النَّفَّاثَاتِ فِي الْعُقَدِ — وَمِن شَرِّ حَاسِدٍ إِذَا حَسَدَ"
كررها 20 مرة اليوم.

سورة الناس (اليوم الثالث):
"قُلْ أَعُوذُ بِرَبِّ النَّاسِ — مَلِكِ النَّاسِ — إِلَٰهِ النَّاسِ — مِن شَرِّ الْوَسْوَاسِ الْخَنَّاسِ — الَّذِي يُوَسْوِسُ فِي صُدُورِ النَّاسِ — مِنَ الْجِنَّةِ وَالنَّاسِ"
كررها 20 مرة اليوم.

احفظت الآن ثلاث سور كاملة! النبي ﷺ قال: قراءتهن ثلاث مرات تعدل قراءة القرآن كله.`,
  },

  {
    id: "memorize-ayat-al-kursi-review",
    title_ar: "خطة حفظ آية الكرسي مع مراجعة أسبوعية",
    title_en: "Memorize Ayat Al-Kursi with Weekly Review",
    slug: "memorize-ayat-al-kursi-review",
    type: "memorize",
    age_group: "9-12",
    content_ar: `آية الكرسي من أعظم آيات القرآن، وهذه خطة سهلة للحفظ والمراجعة:

اليوم 1: استمع للآية كاملة 5 مرات، ثم احفظ أول سطرين بتكرار كل جملة 10 مرات.
اليوم 2: راجع ما سبق 5 مرات، واحفظ الجزء الأوسط بتقسيمه إلى جمل قصيرة.
اليوم 3: احفظ آخر الآية، ثم اربط البداية بالوسط والنهاية.
اليوم 4: تسميع كامل مع ولي الأمر أو المعلم، وتصحيح مواضع التوقف.
اليوم 5: مراجعة خفيفة بعد صلاة المغرب، ثم تسميع بدون نظر.

جدول المراجعة:
- بعد يوم واحد: تسميع مرة كاملة.
- بعد 3 أيام: تسميع كامل مع شرح معنى واحد من الآية.
- بعد 7 أيام: تسميع كامل وكتابة أكثر الكلمات التي تحتاج تثبيتًا.
- كل جمعة: مراجعة الآية مع سورة الإخلاص والمعوذتين.

نصيحة للبطل: لا تتعجل؛ الحفظ القليل المتقن أفضل من الكثير بلا مراجعة.`,
    metadata: {
      reward: "وسام حافظ آية الكرسي",
      memorizationTarget: "آية الكرسي",
      durationDays: 5,
      dailyPlan: ["استماع", "تكرار", "ربط المقاطع", "تسميع", "مراجعة"],
      reviewPlan: ["بعد يوم", "بعد 3 أيام", "بعد أسبوع", "كل جمعة"],
    },
  },
  {
    id: "game-matching-dua-times",
    title_ar: "لعبة توصيل الدعاء بالموقف",
    title_en: "Match the Dua to the Moment",
    slug: "game-matching-dua-times",
    type: "matching",
    age_group: "6-8",
    content_ar: `اقرأ المواقف التالية، ثم صِل كل موقف بالدعاء المناسب:

1. قبل النوم ← باسمك اللهم أموت وأحيا
2. قبل الطعام ← بسم الله
3. عند الخروج من البيت ← بسم الله توكلت على الله
4. عند دخول الخلاء ← اللهم إني أعوذ بك من الخبث والخبائث
5. بعد الانتهاء من الطعام ← الحمد لله الذي أطعمنا وسقانا

طريقة اللعب مع الأسرة:
- اكتب المواقف في بطاقات ذهبية.
- اكتب الأدعية في بطاقات خضراء.
- اقلب البطاقات واختبر ذاكرتك.
- كل إجابة صحيحة = نجمة، وخمس نجوم = وسام الدعاء.`,
    quiz_data: {
      questions: [
        {
          text: "أي دعاء نقوله قبل الطعام؟",
          options: ["بسم الله", "سبحان ربي العظيم", "السلام عليكم"],
          correctAnswer: 0,
        },
        {
          text: "متى نقول: باسمك اللهم أموت وأحيا؟",
          options: ["قبل النوم", "بعد اللعب", "عند المطر"],
          correctAnswer: 0,
        },
      ],
    },
    metadata: {
      reward: "وسام الدعاء اليومي",
      gameType: "matching",
      objective: "ربط الأذكار اليومية بمواقفها بطريقة لعب آمنة.",
    },
  },

  {
    id: "ramadan-kids",
    title_ar: "رمضان للأطفال",
    title_en: "Ramadan for Kids",
    slug: "ramadan-kids",
    type: "story",
    age_group: "6-8",
    content_ar: `رمضان شهر جميل ومميز جدًا عند المسلمين!

ما هو الصيام؟
الصيام يعني أن نتوقف عن الأكل والشرب من الفجر حتى غروب الشمس، طاعة لله.

لماذا نصوم؟
- لأن الله أمرنا بذلك
- لنتعلم الصبر
- لنشعر بالفقراء الذين لا يجدون طعامًا
- الصيام يجعل أجسامنا صحية

ماذا نفعل في رمضان؟
- نقرأ القرآن كثيرًا
- نصلي التراويح مع العائلة
- نساعد الفقراء ونعطيهم الطعام
- نجتمع على الإفطار مع الأسرة

وفي نهاية رمضان يأتي عيد الفطر السعيد! نلبس ملابس جديدة ونفرح ونهنئ بعضنا.

أنت أيضًا يمكنك التدرب على الصيام ساعات قليلة، وكل سنة تزيد حتى تصوم اليوم كله!`,
    metadata: {
      age_appropriate: true,
      category: "عبادات ومواسم",
      value: "الصبر والشكر ومساعدة الآخرين",
      familyPrompt: "اختاروا عمل خير صغيرًا قبل الإفطار وشاركونا كيف شعرتُم.",
    },
  },

  // ------------------------------------------------------------------
  // ZIKR Kids Adventure Pack — مغامرات ذِكر الجديدة
  // ------------------------------------------------------------------
  {
    id: "story-luqman-kind-words",
    title_ar: "لقمان والكلمة الطيبة",
    title_en: "Luqman and the Kind Word",
    slug: "story-luqman-kind-words",
    type: "story",
    age_group: "9-12",
    content_ar: `كان ياسر يحب أن يكون أول من يجيب في الصف، لكنه كان يقاطع أصدقاءه أحيانًا ويضحك على أخطائهم.

في يوم النشاط، طلبت المعلمة من كل طفل أن يكتب كلمة تشجّع زميلًا. كتب ياسر: "أنت تستطيع أن تتعلم، وأنا أساعدك".

فرح صديقه عمر بالكلمة، ثم طلب ياسر منه أن يعلّمه المسألة التي لم يفهمها. اكتشف ياسر أن الكلمة الطيبة لا تجعل الآخرين سعداء فقط، بل تجعل صاحبها ألطف وأقوى.

في المساء قرر أن يجعل لسانه جسرًا للمحبة، لا سببًا للحزن.

الدرس: فكّر قبل أن تتكلم، واجعل كلماتك عونًا لا أذى.`,
    metadata: {
      age_appropriate: true,
      category: "الأخلاق",
      value: "الرفق واحترام الآخرين",
      reward: "وسام الكلمة الطيبة",
      familyPrompt: "كل فرد يقول كلمة تقدير حقيقية لشخص آخر اليوم.",
      objective: "تحويل الكلام الجميل إلى عادة يومية.",
    },
  },
  {
    id: "story-anas-clean-planet",
    title_ar: "أنس وحديقة الحي",
    title_en: "Anas and the Neighborhood Garden",
    slug: "story-anas-clean-planet",
    type: "story",
    age_group: "6-8",
    content_ar: `كان أنس يحب اللعب في الحديقة، لكنه لاحظ أوراقًا وأكوابًا ملقاة على الأرض. قال: "هذه الحديقة بيتنا الصغير، ويجب أن نحافظ عليها".

وضع قفازين وطلب مساعدة والده، ثم جمعا النفايات ووضعاها في سلالها. في اليوم التالي أحضر أنس زجاجة ماء قابلة لإعادة الاستخدام، وشجّع أصدقاءه على ترك المكان أجمل مما وجدوه.

صارت الحديقة أنظف، ووضع الأطفال لوحة صغيرة: "نحب المكان الذي نلعب فيه".

الدرس: النظافة مسؤولية، والاهتمام بالمخلوقات والبيئة من الشكر على النعم.`,
    metadata: {
      age_appropriate: true,
      category: "البيئة والسلوك",
      value: "الأمانة والعناية بالنعم",
      reward: "وسام حارس الحديقة",
      activitySteps: [
        "اختر مكانًا صغيرًا",
        "اجمع المخلفات بأمان مع ولي الأمر",
        "افرز ما يمكن تدويره",
        "اترك المكان أجمل",
      ],
      familyPrompt:
        "نفّذوا مهمة نظافة قصيرة في البيت أو الحديقة مع إشراف كبير.",
    },
  },
  {
    id: "story-safaa-sharing-lunch",
    title_ar: "صفاء وعلبة الطعام",
    title_en: "Safaa and the Lunch Box",
    slug: "story-safaa-sharing-lunch",
    type: "story",
    age_group: "3-5",
    content_ar: `حضرت صفاء إلى المدرسة بعلبة طعام جميلة. رأت صديقتها نورة تنظر إلى طعامها لأنها نسيت علبتها في البيت.

قسمت صفاء طعامها نصفين وقالت: "نأكل معًا، فالفرحة تكبر عندما نشارك". شكرَتها نورة، ثم تذكرت صفاء أن تسأل والدتها قبل مشاركة أي طعام بسبب الحساسية.

عادتا إلى اللعب وهما سعيدتان.

الدرس: المشاركة جميلة، ومعها ننتبه دائمًا إلى السلامة وإذن الكبار.`,
    metadata: {
      age_appropriate: true,
      category: "الرحمة والمشاركة",
      value: "الكرم والانتباه لسلامة الآخرين",
      reward: "قلب العطاء",
      familyPrompt:
        "اختاروا شيئًا آمنًا يمكن مشاركته مع شخص يحتاجه، بعد سؤال ولي الأمر.",
    },
  },
  {
    id: "zikr-runner",
    title_ar: "ذِكر رانر",
    title_en: "ZIKR Runner",
    slug: "zikr-runner",
    type: "game",
    age_group: "6-8",
    content_ar:
      "اجمع النجوم وتجاوز العوائق في رحلة جري آمنة ولطيفة. استخدم اللعبة للتعلم والمرح، وخذ استراحة متى شئت.",
    metadata: {
      category: "ألعاب الحركة الآمنة",
      gameId: "zikr-runner",
      version: 2,
      difficulty: "easy",
      value: "التركيز والمثابرة",
      reward: "نجوم التعلم",
      safetyNote:
        "لا تطلب اللعبة أي بيانات شخصية، والنتائج اختيارية ويمكن لعبها دون تسجيل الدخول.",
    },
  },
  {
    id: "game-memory-dhikr-cards",
    title_ar: "ذاكرة الأذكار اليومية",
    title_en: "Daily Dhikr Memory Cards",
    slug: "game-memory-dhikr-cards",
    type: "game",
    age_group: "6-8",
    memory_pairs: [
      {
        id: "before-sleep",
        situation: "قبل النوم",
        dhikr: "باسمك اللهم أموت وأحيا",
      },
      { id: "before-food", situation: "قبل الطعام", dhikr: "بسم الله" },
      { id: "after-food", situation: "بعد الطعام", dhikr: "الحمد لله" },
      { id: "after-sneeze", situation: "عند العطاس", dhikr: "الحمد لله" },
      {
        id: "enter-home",
        situation: "عند دخول البيت",
        dhikr: "السلام على الأهل",
      },
      {
        id: "wake-up",
        situation: "عند الاستيقاظ من النوم",
        dhikr: "الحمد لله الذي أحيانا بعد ما أماتنا وإليه النشور",
      },
      {
        id: "leave-home",
        situation: "عند الخروج من البيت",
        dhikr: "بسم الله توكلت على الله ولا حول ولا قوة إلا بالله",
      },
      {
        id: "enter-mosque",
        situation: "عند دخول المسجد",
        dhikr: "اللهم افتح لي أبواب رحمتك",
      },
      {
        id: "leave-mosque",
        situation: "عند الخروج من المسجد",
        dhikr: "اللهم إني أسألك من فضلك",
      },
      {
        id: "feel-angry",
        situation: "عند الغضب",
        dhikr: "أعوذ بالله من الشيطان الرجيم",
      },
      {
        id: "rain-falls",
        situation: "عند نزول المطر",
        dhikr: "اللهم صيبًا نافعًا",
      },
    ],
    content_ar: `لعبة بطاقات الذاكرة: اقلب البطاقات وابحث عن كل موقف والذكر المناسب له. استخدم بطاقات آمنة من إعداد الأسرة، ولا تجعل الفوز أهم من التعلم.

الأزواج المقترحة: قبل النوم / باسمك اللهم أموت وأحيا، قبل الطعام / بسم الله، بعد الطعام / الحمد لله، عند العطاس / الحمد لله، عند دخول البيت / السلام على الأهل.

طريقة اللعب: ضع البطاقات مقلوبة، اقلب بطاقتين في كل دور، واذكر المناسبة بصوت لطيف. إذا لم تجد الزوج، أعد البطاقتين مكانهما وتعلم من دورك التالي.`,
    quiz_data: {
      questions: [
        {
          text: "ما الذكر المناسب قبل الطعام؟",
          options: ["بسم الله", "تصبحون على خير", "إلى اللقاء"],
          correctAnswer: 0,
        },
        {
          text: "ماذا نقول بعد العطاس؟",
          options: ["الحمد لله", "سبحان ربي العظيم", "أين الكرة؟"],
          correctAnswer: 0,
        },
      ],
    },
    metadata: {
      category: "ألعاب الذاكرة",
      gameType: "memory",
      gameId: "zikr-memory",
      version: 2,
      difficulty: "easy",
      value: "ربط الذكر بالموقف",
      reward: "وسام الذاكرة",
      activitySteps: [
        "اصنع البطاقات مع كبير",
        "اقلب بطاقتين",
        "اذكر المناسبة",
        "احتفل بالتعلم",
      ],
      safetyNote:
        "لعبة منزلية بإشراف ولي الأمر، ولا تستخدم بطاقات أو صورًا غير مناسبة.",
    },
  },
  {
    id: "game-kindness-spinner",
    title_ar: "عجلة أعمال الخير",
    title_en: "Kindness Spinner",
    slug: "game-kindness-spinner",
    type: "game",
    age_group: "3-5",
    content_ar: `اختر مهمة خير من القائمة: ابتسم لأخيك، ساعد في ترتيب الألعاب، اسقِ نباتًا، قل شكرًا، احكِ قصة لطيفة، أو ادعُ بالخير لشخص تحبه.

يمكن لولي الأمر كتابة المهام على دوائر ورقية، ثم تدوير قلم في الوسط. لا توجد خسارة في هذه اللعبة؛ كل مهمة منجزة تصنع نجمة في شجرة الخير.`,
    metadata: {
      category: "مهام يومية",
      gameType: "daily-challenge",
      value: "الرحمة والتعاون",
      reward: "حديقة الخير",
      durationDays: 7,
      activitySteps: ["اختر مهمة", "نفذها بأمان", "أخبر أسرتك", "أضف نجمة"],
      familyPrompt:
        "شاركوا مهمة واحدة يوميًا، وامتنعوا عن تصوير الأطفال أو نشر أسمائهم دون موافقة الأسرة.",
    },
  },
  {
    id: "game-scenario-smart-choice",
    title_ar: "ماذا ستفعل؟ مدينة الاختيارات",
    title_en: "What Would You Do?",
    slug: "game-scenario-smart-choice",
    type: "game",
    age_group: "9-12",
    content_ar: `أنت في مدينة الاختيارات. اقرأ الموقف واختر التصرف الأقرب إلى الخُلُق الحسن، ثم ناقش السبب مع الأسرة:

الموقف 1: وجدت قلمًا ليس لك في الفصل. اختر: تخبئه، أو تسأل عن صاحبه وتسلمه للمعلم.
الموقف 2: وصلتك رسالة من شخص مجهول يطلب صورتك ومكانك. اختر: لا ترد، وتخبر ولي الأمر.
الموقف 3: أخطأت في حق صديق. اختر: تبرر وتغادر، أو تعتذر وتحاول إصلاح الخطأ.
الموقف 4: اختلف صديقان في لعبة. اختر: تصرخ، أو تقترح دورًا عادلًا وتطلب مساعدة كبير إذا استمر الخلاف.

الدرس: الشجاعة ليست في الصراخ، بل في اختيار الصواب وطلب المساعدة عند الحاجة.`,
    quiz_data: {
      questions: [
        {
          text: "ماذا تفعل مع رسالة من مجهول يطلب صورتك؟",
          options: ["أرسلها بسرعة", "لا أرد وأخبر ولي الأمر", "أرسلها لصديق"],
          correctAnswer: 1,
        },
        {
          text: "أفضل تصرف عند الخطأ في حق صديق؟",
          options: ["الاعتذار والإصلاح", "الضحك", "لوم الآخرين"],
          correctAnswer: 0,
        },
      ],
    },
    metadata: {
      category: "السلامة والقرارات",
      gameType: "scenario",
      value: "الأمانة والحدود الرقمية وطلب المساعدة",
      reward: "وسام الاختيار الحكيم",
      familyPrompt:
        "تحدثوا عن شخص بالغ موثوق يمكن للطفل الرجوع إليه عند القلق أو وصول رسالة غير مريحة.",
      safetyNote:
        "لا تطلب اللعبة أي بيانات شخصية، ولا تشجع الطفل على التواصل مع الغرباء.",
    },
  },
  {
    id: "quiz-akhlaq-adventure",
    title_ar: "اختبار أبطال الأخلاق",
    title_en: "Heroes of Good Character Quiz",
    slug: "quiz-akhlaq-adventure",
    type: "quiz",
    age_group: "9-12",
    content_ar: `رحلة قصيرة من خمسة مواقف. لا تبحث عن أسرع إجابة؛ فكر في أثر كل اختيار على نفسك والآخرين.`,
    quiz_data: {
      questions: [
        {
          text: "رأيت زميلًا وحيدًا في وقت اللعب، ماذا تفعل؟",
          options: ["أتجاهله", "أدعوه بلطف إن أحب اللعب", "أضحك عليه"],
          correctAnswer: 1,
        },
        {
          text: "لم تفهم درسًا، ما الاختيار الأفضل؟",
          options: ["أستسلم", "أسأل المعلم وأتدرب", "ألوم زميلي"],
          correctAnswer: 1,
        },
        {
          text: "غضبت أثناء لعبة، ماذا تفعل؟",
          options: ["آخذ نفسًا وأطلب استراحة", "أكسر اللعبة", "أصرخ في الجميع"],
          correctAnswer: 0,
        },
        {
          text: "وجدت معلومة غير مؤكدة، ماذا تفعل؟",
          options: [
            "أنشرها فورًا",
            "أتثبت وأسأل كبيرًا موثوقًا",
            "أضيف قصة من عندي",
          ],
          correctAnswer: 1,
        },
        {
          text: "ماذا يجعل التعاون ناجحًا؟",
          options: [
            "أن يفوز شخص واحد دائمًا",
            "تقسيم الأدوار واحترام الجميع",
            "رفض المساعدة",
          ],
          correctAnswer: 1,
        },
      ],
    },
    metadata: {
      category: "الأخلاق والمهارات",
      gameType: "quiz",
      value: "التثبت والتعاون وضبط الغضب",
      reward: "تاج الخُلُق الجميل",
      familyPrompt: "بعد الاختبار، اختاروا خلقًا واحدًا لتجربته طوال اليوم.",
    },
  },
  {
    id: "activity-family-shukr-journal",
    title_ar: "دفتر نعمتي اليوم",
    title_en: "My Gratitude Journal",
    slug: "activity-family-shukr-journal",
    type: "coloring",
    age_group: "6-8",
    content_ar: `ارسم ثلاث نعم تفرح بها اليوم، ثم اكتب أو أخبر ولي أمرك لماذا تشكر الله عليها. يمكن أن تكون النعمة شخصًا يحبك، أو صحة، أو بيتًا آمنًا، أو طعامًا، أو فرصة للتعلم.

في أسفل الصفحة أكمل الجملة: "سأستخدم هذه النعمة في ...". لا نقارن رسوماتنا برسومات الآخرين؛ لكل طفل طريقته الجميلة في التعبير.`,
    metadata: {
      category: "التأمل والشكر",
      value: "الشكر والتعبير عن المشاعر",
      reward: "وسام القلب الشاكر",
      activitySteps: [
        "ارسم نعمة",
        "اكتب سبب الشكر",
        "حدد استخدامًا نافعًا",
        "شارك مع الأسرة إن أحببت",
      ],
      familyPrompt:
        "اكتبوا أنتم أيضًا نعمة واحدة في دفتر الأسرة، دون إجبار الطفل على مشاركة مشاعره.",
    },
  },
  {
    id: "activity-wudu-science-safe",
    title_ar: "مختبر الماء والنظافة",
    title_en: "Water and Cleanliness Lab",
    slug: "activity-wudu-science-safe",
    type: "wudu",
    age_group: "9-12",
    content_ar: `نشاط ملاحظة بسيط: ضع ثلاث كميات مختلفة من الماء في أكواب، ثم قارن كيف يمكن للإنسان أن ينظف يديه بكمية معتدلة بدل الإسراف.

اكتب ملاحظتك: متى يكون الماء ضروريًا؟ وكيف نحافظ عليه؟ ثم راجع خطوات الوضوء مع ولي الأمر أو المعلم؛ الهدف هو التعلم والمحافظة على النعمة، وليس اللعب بالماء بلا حاجة.`,
    metadata: {
      category: "الوضوء والبيئة",
      value: "الطهارة والاعتدال وعدم الإسراف",
      reward: "وسام أمين الماء",
      activitySteps: [
        "جهز أكوابًا آمنة",
        "قارن الكميات",
        "اكتب ملاحظة",
        "نظف المكان بعد النشاط",
      ],
      familyPrompt:
        "نفذوا النشاط بجانب حوض مناسب وتحت إشراف كبير لتجنب الانسكاب أو الانزلاق.",
      safetyNote:
        "لا تستخدم الزجاج أو الماء الساخن، ولا تترك الطفل وحده قرب الماء.",
    },
  },
  {
    id: "game-zikr-memory",
    title_ar: "ذاكرة ذِكر",
    title_en: "ZIKR Memory",
    slug: "zikr-memory",
    type: "game",
    age_group: "6-8",
    content_ar: "طابق البطاقات ذات الرموز الأصلية وتعلم بهدوء.",
    metadata: {
      category: "ذاكرة وتركيز",
      gameId: "zikr-memory",
      version: 2,
      difficulty: "easy",
    },
  },
  {
    id: "game-wudu-challenge",
    title_ar: "تحدي الوضوء",
    title_en: "Wudu Challenge",
    slug: "wudu-challenge",
    type: "game",
    age_group: "6-8",
    content_ar: "رتب خطوات الوضوء من المحتوى التعليمي المعتمد.",
    metadata: {
      category: "تعلم إسلامي",
      gameId: "wudu-challenge",
      version: 2,
      difficulty: "easy",
    },
  },
  {
    id: "game-verse-puzzle",
    title_ar: "لغز الآية",
    title_en: "Verse Puzzle",
    slug: "verse-puzzle",
    type: "game",
    age_group: "9-12",
    content_ar: "رتب كلمات النص القرآني الموثق دون تعديل.",
    metadata: {
      category: "القرآن",
      gameId: "verse-puzzle",
      version: 2,
      difficulty: "easy",
    },
  },
  {
    id: "game-zikr-quiz",
    title_ar: "اختبار ذِكر",
    title_en: "ZIKR Quiz",
    slug: "zikr-quiz",
    type: "game",
    age_group: "6-8",
    content_ar: "أجب عن أسئلة قصيرة من المحتوى التعليمي الموثق.",
    metadata: {
      category: "أسئلة وتعلم",
      gameId: "zikr-quiz",
      version: 2,
      difficulty: "easy",
    },
  },
  {
    id: "game-mosque-adventure",
    title_ar: "مغامرة المسجد",
    title_en: "Mosque Adventure",
    slug: "mosque-adventure",
    type: "game",
    age_group: "6-8",
    content_ar: "استكشف خريطة خيالية وأكمل أهدافًا تعليمية صغيرة.",
    metadata: {
      category: "حركة ومغامرة",
      gameId: "mosque-adventure",
      version: 2,
      difficulty: "easy",
    },
  },
  {
    id: "game-zikr-road",
    title_ar: "طريق ذِكر",
    title_en: "ZIKR Road",
    slug: "zikr-road",
    type: "game",
    age_group: "6-8",
    content_ar: "تجاوز العوائق واجمع النجوم في طريق آمن.",
    metadata: {
      category: "حركة ومغامرة",
      gameId: "zikr-road",
      version: 2,
      difficulty: "easy",
    },
  },
  {
    id: "game-alexandria-taxi",
    title_ar: "تاكسي الإسكندرية",
    title_en: "Alexandria Taxi",
    slug: "alexandria-taxi",
    type: "game",
    age_group: "6-8",
    content_ar: "سُق في الكورنيش، والتقط الركاب، ووصّل كل راكب لمكانه بسرعة.",
    metadata: {
      category: "حركة ومغامرة",
      gameId: "alexandria-taxi",
      version: 1,
      difficulty: "easy",
    },
  },
  {
    id: "game-zikr-jump",
    title_ar: "قفزة ذِكر",
    title_en: "ZIKR Jump",
    slug: "zikr-jump",
    type: "game",
    age_group: "6-8",
    content_ar: "اقفز بين المنصات واجمع نجوم التعلم.",
    metadata: {
      category: "حركة ومغامرة",
      gameId: "zikr-jump",
      version: 2,
      difficulty: "easy",
    },
  },
  {
    id: "game-good-deeds",
    title_ar: "أعمال الخير",
    title_en: "Good Deeds",
    slug: "good-deeds",
    type: "game",
    age_group: "3-5",
    content_ar: "اختر مهامًا تعليمية اختيارية داخل عالم اللعبة.",
    metadata: {
      category: "قيم وتعاون",
      gameId: "good-deeds",
      version: 2,
      difficulty: "easy",
    },
  },
  {
    id: "game-hilal-fly",
    title_ar: "طيران الهلال",
    title_en: "Hilal Fly",
    slug: "hilal-fly",
    type: "game",
    age_group: "6-8",
    content_ar: "حرك الهلال اللطيف واجمع النجوم.",
    metadata: {
      category: "أركيد هادئ",
      gameId: "hilal-fly",
      version: 2,
      difficulty: "easy",
    },
  },
  {
    id: "game-mosque-cleanup",
    title_ar: "ترتيب المكان",
    title_en: "Mosque Cleanup",
    slug: "mosque-cleanup",
    type: "game",
    age_group: "6-8",
    content_ar: "رتب بيئة خيالية نظيفة ومحترمة.",
    metadata: {
      category: "قيم وتعاون",
      gameId: "mosque-cleanup",
      version: 2,
      difficulty: "easy",
    },
  },
  {
    id: "game-zikr-coloring",
    title_ar: "تلوين ذِكر",
    title_en: "ZIKR Coloring",
    slug: "zikr-coloring",
    type: "game",
    age_group: "3-5",
    content_ar: "لون رسومات أصلية واحفظها محليًا على جهازك.",
    metadata: {
      category: "إبداع",
      gameId: "zikr-coloring",
      version: 2,
      difficulty: "easy",
    },
  },
  {
    id: "quiz-islamic-basics-plus",
    title_ar: "اختبار معلومات إسلامية ممتعة",
    title_en: "Fun Islamic Knowledge Quiz",
    slug: "quiz-islamic-basics-plus",
    type: "quiz",
    age_group: "9-12",
    quiz_data: {
      questions: [
        {
          text: "كم عدد سور القرآن الكريم؟",
          options: ["112", "113", "114", "115"],
          correctAnswer: 2,
        },
        {
          text: "ما أطول سورة في القرآن الكريم؟",
          options: ["يوسف", "البقرة", "آل عمران", "النساء"],
          correctAnswer: 1,
        },
        {
          text: "ما أول سورة في ترتيب المصحف؟",
          options: ["الفاتحة", "الإخلاص", "الناس", "يس"],
          correctAnswer: 0,
        },
        {
          text: "كم عدد ركعات صلاة الفجر؟",
          options: ["ثلاث", "أربع", "ركعتان", "خمس"],
          correctAnswer: 2,
        },
        {
          text: "كم عدد ركعات صلاة المغرب؟",
          options: ["ركعتان", "ثلاث", "أربع", "ست"],
          correctAnswer: 1,
        },
        {
          text: "إلى أي اتجاه يتجه المسلمون في الصلاة؟",
          options: [
            "المسجد الأقصى",
            "جبل عرفة",
            "المسجد النبوي",
            "الكعبة المشرفة",
          ],
          correctAnswer: 3,
        },
        {
          text: "في أي مدينة وُلد النبي محمد ﷺ؟",
          options: ["مكة المكرمة", "المدينة المنورة", "الطائف", "القدس"],
          correctAnswer: 0,
        },
        {
          text: "ما أول كلمة نزلت من القرآن الكريم؟",
          options: ["قل", "اقرأ", "الحمد", "يا أيها الناس"],
          correctAnswer: 1,
        },
        {
          text: "من هو أول مؤذن في الإسلام؟",
          options: [
            "عمر بن الخطاب",
            "أبو بكر الصديق",
            "عثمان بن عفان",
            "بلال بن رباح",
          ],
          correctAnswer: 3,
        },
        {
          text: "في أي شهر هجري يقع عيد الأضحى؟",
          options: ["ذو الحجة", "رمضان", "شوال", "محرم"],
          correctAnswer: 0,
        },
        {
          text: "من النبي الذي بنى الكعبة المشرفة مع ابنه إسماعيل؟",
          options: ["نوح", "موسى", "إبراهيم", "عيسى"],
          correctAnswer: 2,
        },
        {
          text: "أي نبي ابتلعه الحوت ثم نجّاه الله؟",
          options: ["يونس", "يوسف", "هود", "صالح"],
          correctAnswer: 0,
        },
      ],
    },
    metadata: {
      category: "معلومات إسلامية",
      reward: "نجمة المعرفة",
      familyPrompt:
        "اختاروا سؤالًا واحدًا من الاختبار وابحثوا عن قصته أو معناه معًا في مصدر موثوق.",
    },
  },
  {
    id: "quiz-akhlaq-daily-life",
    title_ar: "اختبار آداب يومي: ماذا أفعل؟",
    title_en: "Daily Manners Quiz: What Should I Do?",
    slug: "quiz-akhlaq-daily-life",
    type: "quiz",
    age_group: "9-12",
    quiz_data: {
      questions: [
        {
          text: "عندما تقابل جارك في الصباح، ماذا تقول؟",
          options: ["أتجاهله", "أقول: السلام عليكم", "أركض بعيدًا"],
          correctAnswer: 1,
        },
        {
          text: "وجدت محفظة ليست لك في الشارع، ماذا تفعل؟",
          options: [
            "أسلّمها لشخص كبير موثوق ليعيدها لصاحبها",
            "آخذها لنفسي",
            "أتركها وأمضي",
          ],
          correctAnswer: 0,
        },
        {
          text: "طلبت منك أمك مساعدة وأنت تلعب، ما التصرف الأفضل؟",
          options: ["أصرخ وأرفض", "أتجاهل الطلب", "أساعدها بسرور ثم أكمل لعبي"],
          correctAnswer: 2,
        },
        {
          text: "زميلك يجلس وحده ولا يجد من يلعب معه، ماذا تفعل؟",
          options: ["أضحك عليه", "أدعوه ليلعب معنا", "أبتعد عنه"],
          correctAnswer: 1,
        },
        {
          text: "تريد لعبة يلعب بها أخوك الآن، ماذا تفعل؟",
          options: ["أخطفها منه", "أبكي وأصرخ", "أطلب بلطف وأنتظر دوري"],
          correctAnswer: 2,
        },
        {
          text: "قبل أن تأكل، ما الأدب الصحيح؟",
          options: [
            "أغسل يدي وأقول: بسم الله",
            "أبدأ بسرعة بلا كلام",
            "ألعب بالطعام",
          ],
          correctAnswer: 0,
        },
        {
          text: "رأيت قطة جائعة في الطريق، ما التصرف اللطيف؟",
          options: [
            "أخيفها لتبتعد",
            "أطلب من شخص كبير أن نساعدها برفق",
            "أرميها بحجر",
          ],
          correctAnswer: 1,
        },
        {
          text: "طلب منك شخص غريب أن تذهب معه، ماذا تفعل؟",
          options: [
            "أذهب معه",
            "أعطيه عنواني",
            "أرفض وأبتعد وأخبر شخصًا موثوقًا",
          ],
          correctAnswer: 2,
        },
        {
          text: "رأيت صديقك حزينًا، ما الأفضل؟",
          options: [
            "أتجاهله",
            "أقترب منه بلطف وأسأله كيف أساعده",
            "أضحك على حزنه",
          ],
          correctAnswer: 1,
        },
        {
          text: "سألك المعلم هل أنهيت واجبك وأنت لم تنهه، ماذا تقول؟",
          options: [
            "أقول الصدق وأعد بإكماله",
            "أقول: نعم أنهيته",
            "أسكت وأنظر بعيدًا",
          ],
          correctAnswer: 0,
        },
        {
          text: "أين نضع بقايا الطعام والأوراق بعد اللعب؟",
          options: ["في الشارع", "تحت الشجرة", "في سلة المهملات"],
          correctAnswer: 2,
        },
        {
          text: "اختلفت مع صديقك في اللعب، ما الحل الجميل؟",
          options: [
            "نتناوب بالدور ونتحدث بهدوء",
            "أرفع صوتي عليه",
            "أترك اللعبة غاضبًا وأقاطعه",
          ],
          correctAnswer: 0,
        },
      ],
    },
    metadata: {
      category: "الأخلاق اليومية",
      reward: "وسام الأدب الجميل",
      familyPrompt:
        "اطلبوا من الطفل أن يحكي موقفًا حدث له هذا الأسبوع، ثم ناقشوا ماذا كان يمكن أن يفعل بأفضل صورة.",
      safetyNote:
        "الأسئلة لا تطلب أي بيانات شخصية. وإذا شعر الطفل بالقلق من شخص أو موقف، فليخبر ولي أمره فورًا.",
    },
  },
  {
    id: "game-letter-lab",
    title_ar: "مختبر الحروف",
    title_en: "Arabic Letter Lab",
    slug: "letter-lab",
    type: "game",
    age_group: "3-5",
    content_ar: "لعبة تعليمية قصيرة للتعرف على الحروف العربية ومطابقتها.",
    content_en:
      "A short educational game for recognizing and matching Arabic letters.",
    metadata: {
      gameId: "letter-lab",
      version: 1,
      difficulty: "easy",
      category: "لغة وتعلم",
      objective: "مطابقة الحروف العربية",
      safetyNote:
        "اللعب مستقل عن المقارنة مع الآخرين ويُنصح بالتفاعل مع أحد الوالدين.",
    },
  },
];

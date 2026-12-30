/**
 * مدخل القصص كما يُخزَّن في content/narrative-corpus/stories/<slug>.json.
 *
 * المدخل محطات مرتّبة، لا متن واحد: كل محطة عنوان ونوع ونص مسند ينتهي بإحالته إلى صفحة
 * التفسير التي كُتب عليها، ثم تُلحق بالمدخل قوائم الخلاف والأخبار التي لا يُحتج بها وما لم
 * يُسجَّل والمصادر — على بناء مدخل العالم والغزوة في هذا المستودع.
 *
 * والمفاتيح هنا بالصيغة التي يكتبها المحرر (snake_case)، والخدمة تُطبّعها عند القراءة.
 * المصدر النصي تفسير ابن كثير والطبري، وهو ما يقبله فحص الكوربس لهذا القسم.
 */
export type StoryNarrativeStation = {
  /** ترتيب القراءة داخل المدخل: ١ أولًا. */
  order: number;
  title: string;
  /** نوع المحطة كما في SCHEMA.md: context، events، story، outcome، lessons. */
  section_type: string;
  /** المتن، وإحالته في آخره: (تفسير ابن كثير، ج٦ ص٢٩٨). */
  body: string;
};

export type StoryNarrativeSource = {
  work: string;
  author?: string;
  edition?: string;
  locator?: string;
  url?: string;
};

export type StoryNarrativeQuranRef = { surah: string; ayah: string };

export type StoryNarrativeContested = { claim: string; positions: string; resolution?: string };

export type StoryNarrativeWeakReport = { report: string; grading?: string; source?: string };

export type StoryNarrative = {
  kind?: string;
  slug: string;
  /**
   * ترتيب المدخل في الفهرس، اختياري: القسم يُقرأ بالترتيب الذي يضعه المحرر، وما لا ترتيب له
   * يُقرأ بعد المرتّب بالحروف الأبجدية على الـslug. فالواجهة لا تنتظر اكتمال الحقل في الكوربس.
   */
  order?: number;
  title: string;
  category?: string;
  summary?: string;
  covers?: string;
  stations: StoryNarrativeStation[];
  quran_refs?: StoryNarrativeQuranRef[];
  sources?: StoryNarrativeSource[];
  contested?: StoryNarrativeContested[];
  weak_reports?: StoryNarrativeWeakReport[];
  not_recorded?: string[];
  reviewed_against_range?: {
    work: string;
    from: string;
    to: string;
    reviewed_at: string;
    reviewer: string;
  }[];
  editorial_notes?: string;
};

/** الشكل الذي تقرأه الصفحة: قوائم مضمونة الوجود، والمحطات مرتّبة. */
export type StoryNarrativeView = {
  slug: string;
  /** The entry's place in the index, or null when the entry carries none. */
  order: number | null;
  title: string;
  summary: string | null;
  covers: string | null;
  stations: StoryNarrativeStation[];
  quranRefs: StoryNarrativeQuranRef[];
  sources: StoryNarrativeSource[];
  contested: StoryNarrativeContested[];
  weakReports: StoryNarrativeWeakReport[];
  notRecorded: string[];
  editorialNotes: string | null;
};

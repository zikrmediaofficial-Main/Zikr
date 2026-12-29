/**
 * سرد العالم كما يُخزَّن في content/narrative-corpus/scholars/<slug>.json.
 *
 * المدخل محطات لا أقسام: حياة العالم مواضعُها في كتب التراجم، فتُسمّى المحطة وتُسند، ثم تُلحق
 * بها قوائم الخلاف والأخبار التي لا يُحتج بها وما لم يُسجَّل والمصادر — كما في مدخل الصحابي.
 * والمفاتيح هنا بالصيغة التي يكتبها المحرر (snake_case)، والخدمة تُطبّعها عند القراءة.
 */
export type ScholarNarrativeStation = {
  order: number;
  title: string;
  title_en?: string;
  /** نوع المحطة: lineage, birth, memory, knowledge, transmission, reception, trial, worship, death, lessons */
  event_type: string;
  body: string;
};

export type ScholarNarrativeSource = {
  work: string;
  author: string;
  edition: string;
  locator: string;
  url: string;
};

export type ScholarNarrativeContested = { claim: string; positions: string; resolution?: string };

export type ScholarNarrativeWeakReport = { report: string; grading: string; source: string };

export type ScholarNarrative = {
  kind: "scholar";
  slug: string;
  name: string;
  covers?: string;
  stations: ScholarNarrativeStation[];
  sources: ScholarNarrativeSource[];
  contested?: ScholarNarrativeContested[];
  weak_reports?: ScholarNarrativeWeakReport[];
  not_recorded?: string[];
  editorial_notes?: string;
};

/** الشكل الذي تقرأه الصفحة: قوائم مضمونة الوجود بعد التطبيع. */
export type ScholarNarrativeView = {
  slug: string;
  name: string;
  covers: string | null;
  stations: ScholarNarrativeStation[];
  sources: ScholarNarrativeSource[];
  contested: ScholarNarrativeContested[];
  weakReports: ScholarNarrativeWeakReport[];
  notRecorded: string[];
  editorialNotes: string | null;
};

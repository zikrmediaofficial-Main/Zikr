/** أشكال سرد المرحلة كما تُخزَّن في ملفات JSON تحت narratives/. */
export type SeerahNarrativeSection = {
  /**
   * مفتاح النوع، بنفس الاسم والمفردات التي يستعملها متن الأنبياء والغزوات: لهجة واحدة للأقسام
   * الثلاثة، فلا يحتاج المحرر أن يعرف أيّ ملف يكتب فيه أيّ اسم.
   */
  section_type: "place_time" | "lineage_before" | "events" | "lessons" | "sources";
  title: string;
  body: string;
  /**
   * English for this section, when it has been written. Both are optional and both fall
   * back to the Arabic: a stage that is half translated must still read as one page, and
   * the page marks the untranslated sections rather than passing Arabic off as English.
   */
  title_en?: string;
  body_en?: string;
};

export type SeerahNarrativeSource = {
  work: string;
  author: string;
  edition: string;
  locator: string;
  url: string;
};

export type SeerahNarrativeContested = { claim: string; positions: string; resolution?: string };

export type SeerahNarrativeWeakReport = { report: string; grading: string; source: string };

export type SeerahNarrative = {
  slug: string;
  order: number;
  stations: SeerahNarrativeSection[];
  contested: SeerahNarrativeContested[];
  weakReports: SeerahNarrativeWeakReport[];
  notRecorded: string[];
  editorialNotes: string;
  /**
   * A line shown above the sections when the stage is being read in English, saying what the
   * reader is looking at: the source in Arabic with English around it, verses in the site's
   * translation, hadith left in Arabic.
   */
  notice_en?: string;
  sources: SeerahNarrativeSource[];
};

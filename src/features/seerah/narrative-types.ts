/** أشكال سرد المرحلة كما تُخزَّن في ملفات JSON تحت narratives/. */
export type SeerahNarrativeSection = {
  key: "place_time" | "lineage_before" | "events" | "lessons" | "sources";
  title: string;
  body: string;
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
  sections: SeerahNarrativeSection[];
  contested: SeerahNarrativeContested[];
  weakReports: SeerahNarrativeWeakReport[];
  notRecorded: string[];
  editorialNotes: string;
  sources: SeerahNarrativeSource[];
};

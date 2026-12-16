export interface DuaCategory {
  id: string;
  nameAr: string;
  nameEn: string;
  slug: string;
  icon?: string;
}

export interface Dua {
  id: string;
  titleAr: string;
  titleEn: string;
  slug: string;
  textAr: string;
  textEn?: string;
  occasionAr?: string;
  occasionEn?: string;
  sourceAr?: string;
  sourceEn?: string;
  sourceUrl?: string;
  benefitsAr?: string;
  benefitsEn?: string;
  /** True when the wording is the team's own composition, not a transmitted text. */
  isComposition?: boolean;
  /** True when the wording is transmitted, which means a source is expected and must be shown. */
  isTransmitted?: boolean;
  /** Machine-readable reference from metadata, e.g. "tirmidhi:2140" or "quran:25:74". */
  reference?: string;
  categoryId?: string;
  published: boolean;
  contentLocale?: "ar" | "en";
}


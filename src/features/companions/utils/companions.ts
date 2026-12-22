import { ARABIC_MARKS } from "@/lib/search/arabic-marks";
export type CompanionSummary = {
  id: string;
  name_ar: string;
  category: string | null;
};

// The six categories the data is normalised to (see
// supabase/migrations/20261217190000_companions_one_category_vocabulary.sql). A free-text column
// let ten labels accumulate for sixteen people, with two pairs meaning the same thing and the
// first caliph filed under «الصحابة»; the slugs are the vocabulary and these maps are its words.
export const CATEGORY_LABELS: Record<string, string> = {
  khulafa: 'الخلفاء الراشدون',
  mothers: 'أمهات المؤمنين',
  sabiqun: 'السابقون إلى الإسلام',
  qada: 'القادة',
  ulama: 'العلماء والرواة',
  ansar: 'الأنصار',
};

// Some rows store the Arabic category itself rather than the slug, so the English map
// covers both spellings.
const CATEGORY_LABELS_EN: Record<string, string> = {
  khulafa: 'The rightly guided caliphs',
  mothers: 'The Mothers of the Believers',
  sabiqun: 'The first to accept Islam',
  qada: 'Commanders',
  ulama: 'Scholars and narrators',
  ansar: 'The Ansar',
  'أمهات المؤمنين': 'The Mothers of the Believers',
  'الصحابة الكرام': 'The Companions',
  'الخلفاء الراشدون': 'The rightly guided caliphs',
  'السابقون إلى الإسلام': 'The first to accept Islam',
  'القادة': 'Commanders',
};

export function companionCategoryLabel(category: string | null, locale: 'ar' | 'en' = 'ar') {
  const labels = locale === 'en' ? CATEGORY_LABELS_EN : CATEGORY_LABELS;
  if (!category) return locale === 'en' ? 'The Companions' : 'الصحابة الكرام';
  return labels[category] ?? (locale === 'en' ? 'The Companions' : category);
}

function normalizedName(name: string) {
  return name.trim().replace(ARABIC_MARKS, '').replace(/\s+/g, ' ');
}

/**
 * Historical imports created alternate slugs for several companions. Prefer the
 * categorized source row and keep all source rows untouched in the database.
 */
export function uniqueCompanionSummaries<T extends CompanionSummary>(rows: T[]) {
  const unique = new Map<string, T>();

  for (const row of rows) {
    const key = normalizedName(row.name_ar);
    const existing = unique.get(key);
    if (!existing || (!existing.category && row.category)) {
      unique.set(key, row);
    }
  }

  return [...unique.values()];
}

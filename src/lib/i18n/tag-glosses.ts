/**
 * English glosses for the Arabic tags on library items.
 *
 * The library's items are already translated: every published row carries title_en and summary_en,
 * and the page and the service both switch to them on /en. The tags did not, because they are
 * free-form text stored per row with no English column anywhere in the schema - so an English reader
 * got English prose with #رجب and #الأشهر الحرم sitting in it.
 *
 * Measured 2026-12-21: 151 published items, 68 of them carrying at least one Arabic tag, and
 * **75 distinct Arabic tags** across the whole library. That is a closed vocabulary small enough to
 * write once, which is why this is a table rather than a budget or a backfill. If a future tag is not
 * here the original Arabic is shown unchanged, so an unknown tag degrades to what the page does today
 * rather than to a blank.
 *
 * A gloss, not a translation: «الأشهر الحرم» is the sacred months, «درجة الحديث» is the hadith's
 * grading, and «تخريج» is the citation of a hadith's sources. Where a term has no short English
 * equivalent that a reader would recognise, the gloss describes it.
 */
export const TAG_GLOSSES: Readonly<Record<string, string>> = {
  "آداب": "Etiquette",
  "أذكار الصباح": "Morning remembrance",
  "أذكار المساء": "Evening remembrance",
  "أسرة": "Family",
  "الأسرة": "Family",
  "إيمان": "Faith",
  "الأخلاق": "Character",
  "الأذكار": "Remembrance",
  "الأشهر الحرم": "The sacred months",
  "الأطفال": "Children",
  "الأمانة": "Trustworthiness",
  "الإعلام": "Media",
  "الاستمرارية": "Consistency",
  "البحث": "Research",
  "البحث المدرسي": "School research",
  "التاريخ": "History",
  "التثبت": "Verification",
  "التجويد": "Recitation rules",
  "التحرير": "Editing",
  "التحقق": "Fact-checking",
  "التحقق الرقمي": "Digital verification",
  "التخريج": "Hadith citation",
  "التدبر": "Reflection",
  "التربية": "Upbringing",
  "التركيز": "Focus",
  "التزكية": "Purification of the self",
  "تزكية": "Purification of the self",
  "التعلم": "Learning",
  "التعليم": "Teaching",
  "تعليم": "Teaching",
  "التفسير": "Quran commentary",
  "التقنية": "Technology",
  "التنبيهات": "Notifications",
  "التوثيق": "Documentation",
  "الجغرافيا": "Geography",
  "الحديث": "Hadith",
  "الحساب": "Accountability",
  "الحضارة": "Civilisation",
  "الحفظ": "Memorisation",
  "الدراسة": "Study",
  "الدعاء": "Supplication",
  "الدعم": "Support",
  "الذكر": "Remembrance",
  "الرحمة": "Mercy",
  "الزكاة": "Zakat",
  "السنة": "The Sunnah",
  "السيرة": "The Prophetic biography",
  "الشكر": "Gratitude",
  "الصحة": "Health",
  "الصحة النفسية": "Mental health",
  "الصلاة": "Prayer",
  "الصيام": "Fasting",
  "الطلاب": "Students",
  "الطمأنينة": "Tranquillity",
  "العبادات": "Acts of worship",
  "العبادة": "Worship",
  "العمل": "Action",
  "الفقه": "Fiqh",
  "القبلة": "Qibla",
  "القرآن": "The Quran",
  "القراءة": "Reading",
  "المال": "Wealth",
  "المجتمع": "Community",
  "المصادر": "Sources",
  "المعاملات": "Transactions",
  "النبي": "The Prophet",
  "الهاتف": "Phone",
  "تنظيم الوقت": "Time management",
  "درجة الحديث": "Hadith grading",
  "ذِكر": "ZIKR",
  "رجب": "Rajab",
  "صلة الرحم": "Kinship ties",
  "قصص الأطفال": "Children's stories",
  "محتوى أصلي": "Original content",
  "معرفة": "Knowledge",
};

/** The tag as an English reader should see it, falling back to the tag itself. */
export function glossTag(tag: string): string {
  return TAG_GLOSSES[tag] ?? tag;
}

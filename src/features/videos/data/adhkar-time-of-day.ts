/**
 * What a dhikr's own words say about when it is said, where the stored tag disagrees.
 *
 * WHY THIS FILE EXISTS
 *
 * The adhkar selection asks each source for its `timeOfDay` and lets a "morning" slot draw only from
 * morning and "any". On 30 December 2026 an audit of the corpus found four of the seven curated
 * entries tagged "any" that belong to a named time - سيد الاستغفار and «بسم الله الذي لا يضر» are
 * morning-and-evening dhikr, and «سبحان الله والحمد لله والله أكبر بعد الصلاة» and «أستغفر الله …
 * اللهم أنت السلام» are after-prayer dhikr. Every one of them was wrong in the same direction: the
 * tag widened the pool, and two of them would let an after-prayer dhikr play at six in the morning.
 *
 * That is the same defect as a hand-written hadith number or a band written for one case: a label
 * that describes the category its author had in mind rather than what the text says. So the tag is
 * corrected here, by identity, with the reason beside it - and the dhikr whose words are an any-hour
 * form (tasbih, tahmid, takbir, tahlil, istighfar, Quran recitation) are marked any for the same
 * recorded reason, rather than by the category they happen to sit in.
 *
 * What is deliberately not here: anything that names its time in its own words, or that the sunnah
 * fixes to an occasion. «أصبحنا وأصبح الملك لله» stays morning, «باسمك اللهم أموت وأحيا» stays sleep.
 * A morning slot saying an evening dhikr is worse than an empty slot.
 */

export type AdhkarTimeOfDay = "morning" | "evening" | "any";

/** A tag that was wrong, and why the text says otherwise. */
export type AdhkarTimeOfDayCorrection = {
  /** The curated entry id whose tag is being corrected. */
  id: string;
  to: Exclude<AdhkarTimeOfDay, "any">;
  reason: string;
};

/**
 * The four "any" tags that belong to a named time.
 *
 * Each reason names what in the source fixes the time, so the next reader can check it rather than
 * take this file's word for it.
 */
export const ADHKAR_TIME_OF_DAY_CORRECTIONS: readonly AdhkarTimeOfDayCorrection[] = [
  {
    id: "curated-adhkar-morning-evening",
    to: "morning",
    reason: "سيد الاستغفار: البخاري 6306 في باب أفضل الاستغفار، والسنة أن يُقال حين يصبح وحين يمسي؛ نصّه لا يذكر وقتًا، لكن موضعه في السنة وقتٌ مسمّى.",
  },
  {
    id: "curated-adhkar-post-prayer",
    to: "evening",
    reason: "«سبحان الله والحمد لله والله أكبر» بعد كل صلاة مكتوبة: البخاري 843 في باب الذكر بعد الصلاة؛ التسبيح نفسه أيّ وقت، لكن هذا الذكر بعينه موضعه بعد الصلاة، ووسمُه any كان يُدخله فتحة الصباح.",
  },
  {
    id: "curated-adhkar-dhikr-after-salah",
    to: "evening",
    reason: "«أستغفر الله… اللهم أنت السلام»: مسلم 591 في باب استحباب الذكر بعد الصلاة؛ موضعه بعد الصلاة لا أيّ ساعة.",
  },
  {
    id: "curated-adhkar-bismillah-protection",
    to: "morning",
    reason: "«بسم الله الذي لا يضر مع اسمه شيء»: حصن المسلم 86 من أذكار الصباح والمساء، فوسمُه any كان يوسّع الفتحات بغير حق.",
  },
];

/**
 * A dhikr whose words are an any-hour form, and the reason it is one.
 *
 * `match` is a phrase from the dhikr itself, compared after stripping diacritics, so the entry names
 * the text rather than an id the database assigns.
 */
export type AdhkarAnyHourForm = { match: string; reason: string; allowSuffix?: boolean };

export const ADHKAR_ANY_HOUR_FORMS: readonly AdhkarAnyHourForm[] = [
  { match: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ", reason: "تسبيح مجرّد، لا يذكر وقتًا في نصه." },
  { match: "لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ", reason: "تهليل، وهو من الأذكار المطلقة لا الموقوتة.", allowSuffix: true },
  { match: "أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ", reason: "يُقال عند النزول بأي مكان، فليس مربوطًا بوقت." },
  { match: "سُبْحَانَ اللَّهِ (33) وَالْحَمْدُ لِلَّهِ (33) وَاللَّهُ أَكْبَرُ (34)", reason: "تسبيح وتحميد وتكبير بأعدادها؛ موضعها قبل النوم في السنة، وألفاظها أذكار مطلقة." },
  { match: "آية الكرسي", reason: "قرآن يتلى في أي وقت؛ ورودها في أذكار النوم موضعٌ لا توقيت.", allowSuffix: true },
  { match: "قُلْ هُوَ اللَّهُ أَحَدٌ، والمعوذتين", reason: "قرآن يتلى في أي وقت.", allowSuffix: true },
  { match: "لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ، سُبْحَانَ اللَّهِ", reason: "تهليل وتسبيح وتحميد وتكبير؛ ألفاظها أذكار مطلقة." },
  { match: "أَسْتَغْفِرُ اللَّهَ", reason: "استغفار، وهو مطلق في القرآن: «واستغفروا الله» بلا وقت." },
  { match: "سُبْحَانَ اللَّهِ", reason: "تسبيح مطلق." },
  { match: "الْحَمْدُ لِلَّهِ", reason: "تحميد مطلق." },
  { match: "اللَّهُ أَكْبَرُ", reason: "تكبير مطلق." },
];

/**
 * The same four corrections, matched by the text rather than the curated id.
 *
 * The selection draws from the database's own rows first and only falls back to the curated list, so
 * a correction that only knew curated ids would leave the row the slot actually drew uncorrected -
 * the same defect in a new place. These are checked before the any-hour forms, because «سبحان الله
 * والحمد لله والله أكبر بعد الصلاة» contains «سبحان الله» and would otherwise be read as a tasbih.
 */
export type AdhkarTimeOfDayTextCorrection = { match: string; to: Exclude<AdhkarTimeOfDay, "any">; reason: string };

export const ADHKAR_TIME_OF_DAY_TEXT_CORRECTIONS: readonly AdhkarTimeOfDayTextCorrection[] = [
  {
    match: "اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَهَ إِلَّا أَنْتَ، خَلَقْتَنِي",
    to: "morning",
    reason: "سيد الاستغفار: البخاري 6306، والسنة أن يُقال صباحًا ومساءً؛ موضعه وقت مسمّى لا أيّ ساعة.",
  },
  {
    match: "سبحان الله، والحمد لله، والله أكبر — ثلاثاً وثلاثين بعد كل صلاة مكتوبة",
    to: "evening",
    reason: "البخاري 843، باب الذكر بعد الصلاة: موضعه بعد الصلاة المكتوبة لا فتحة الصباح.",
  },
  {
    match: "أستغفر الله، أستغفر الله، أستغفر الله. اللهم أنت السلام",
    to: "evening",
    reason: "مسلم 591، باب استحباب الذكر بعد الصلاة: موضعه بعد الصلاة.",
  },
  {
    match: "بسم الله الذي لا يضر مع اسمه شيء في الأرض ولا في السماء",
    to: "morning",
    reason: "حصن المسلم 86 من أذكار الصباح والمساء، لا من الأذكار المطلقة.",
  },
];

/** Diacritics, tatweel and punctuation carry no meaning for a text comparison. */
function comparable(text: string): string {
  return String(text ?? "")
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The time this dhikr belongs to, by its identity and its words.
 *
 * A correction wins over a stored tag, an any-hour form wins over a stored tag, and a dhikr with
 * neither keeps whatever it declared. Nothing is widened by default: a source with no tag is still
 * "any", which is what the selection already did, but a source whose text says otherwise is fixed
 * here rather than in the slot that drew it.
 */
export function adhkarTimeOfDayFor(item: {
  id?: unknown;
  text?: unknown;
  timeOfDay?: string | null;
}): AdhkarTimeOfDay {
  const id = typeof item.id === "string" ? item.id : "";
  const correction = ADHKAR_TIME_OF_DAY_CORRECTIONS.find((entry) => entry.id === id);
  if (correction) return correction.to;
  const text = comparable(String(item.text ?? ""));
  if (text) {
    for (const correction of ADHKAR_TIME_OF_DAY_TEXT_CORRECTIONS) {
      const needle = comparable(correction.match);
      if (needle && text.includes(needle)) return correction.to;
    }
    for (const form of ADHKAR_ANY_HOUR_FORMS) {
      const needle = comparable(form.match);
      // A dhikr IS the form, it does not merely contain it: «الحمد لله الذي أحيانا بعد ما أماتنا» opens
      // with a tahmid and is a wake-up dhikr, while «الحمد لله» on its own is the tahmid. A form that
      // may legitimately continue (a whole ayah, a tahlil followed by tasbih) says so itself.
      if (!needle) continue;
      if (text === needle || (form.allowSuffix === true && text.startsWith(needle))) return "any";
    }
  }
  const declared = item.timeOfDay;
  return declared === "morning" || declared === "evening" || declared === "any" ? declared : "any";
}

/** Why a dhikr got the time it got, for the studio and for a reader of a skip reason. */
export function adhkarTimeOfDayReason(item: { id?: unknown; text?: unknown; timeOfDay?: string | null }): string | null {
  const id = typeof item.id === "string" ? item.id : "";
  const correction = ADHKAR_TIME_OF_DAY_CORRECTIONS.find((entry) => entry.id === id);
  if (correction) return correction.reason;
  const text = comparable(String(item.text ?? ""));
  for (const correction of ADHKAR_TIME_OF_DAY_TEXT_CORRECTIONS) {
    const needle = comparable(correction.match);
    if (needle && text.includes(needle)) return correction.reason;
  }
  for (const form of ADHKAR_ANY_HOUR_FORMS) {
    const needle = comparable(form.match);
    if (!needle) continue;
    if (text === needle || (form.allowSuffix === true && text.startsWith(needle))) return form.reason;
  }
  return null;
}

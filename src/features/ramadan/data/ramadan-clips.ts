/**
 * The thirty daily Ramadan clips, as a plan the studio renders from.
 *
 * Each entry is a day, an idea and the verse it is built on. The verse text is
 * deliberately not stored here: the studio pulls the Uthmani text from the site's
 * own Quran data when it renders, so no scripture is retyped by hand in this file.
 * References stay in Latin digits, per the project's digit rule for references.
 *
 * Nothing in this list is published. The section shows the day's card and says
 * plainly that the clip appears when the studio has rendered it; the video factory
 * is what turns one of these into a file.
 */

export interface RamadanClipPlan {
  day: number;
  titleAr: string;
  titleEn: string;
  /** One line the clip opens on. */
  hookAr: string;
  hookEn: string;
  /** surah:ayah, Latin digits, exactly as the Quran data keys it. */
  reference: string;
  /** What the day is for, in the month's own arc. */
  arcAr: string;
  arcEn: string;
}

export const RAMADAN_CLIP_PLAN: readonly RamadanClipPlan[] = [
  { day: 1, titleAr: "ليه نصوم؟", titleEn: "Why fast?", hookAr: "الصيام مش جوع بس. إيه اللي بيتغير جواك في التلاتين يوم؟", hookEn: "Fasting is not just hunger. What changes inside you over thirty days?", reference: "2:183", arcAr: "البداية", arcEn: "The beginning" },
  { day: 2, titleAr: "شهر القرآن", titleEn: "The month of the Quran", hookAr: "القرآن نزل في الشهر ده. طب إنت هتقرأ منه قد إيه؟", hookEn: "The Quran came down in this month. How much of it will you read?", reference: "2:185", arcAr: "البداية", arcEn: "The beginning" },
  { day: 3, titleAr: "قريب منك", titleEn: "Near you", hookAr: "مش محتاج ترفع صوتك. هو سامعك قبل ما تتكلم.", hookEn: "You do not need to raise your voice. He hears you before you speak.", reference: "2:186", arcAr: "الدعاء", arcEn: "Supplication" },
  { day: 4, titleAr: "الخيط الأبيض", titleEn: "The white thread", hookAr: "السحور بركة، والفرق بين الصيام والفطر خط واحد في السما.", hookEn: "Suhoor carries a blessing, and the line between fasting and eating is drawn in the sky.", reference: "2:187", arcAr: "السحور", arcEn: "Suhoor" },
  { day: 5, titleAr: "اذكروني", titleEn: "Remember Me", hookAr: "الذكر مش كلمات بتتقال. ده حبل بيرجعك كل ما تنسى.", hookEn: "Remembrance is not words you say. It is a rope that brings you back each time you forget.", reference: "2:152", arcAr: "الذكر", arcEn: "Remembrance" },
  { day: 6, titleAr: "الطمأنينة", titleEn: "Stillness", hookAr: "القلق اللي جواك مش هيسكنه غير حاجة واحدة.", hookEn: "The restlessness inside you settles for one thing only.", reference: "13:28", arcAr: "الذكر", arcEn: "Remembrance" },
  { day: 7, titleAr: "لا تقنط", titleEn: "Do not despair", hookAr: "مهما بعدت، الباب اللي بترجع منه مفتوح.", hookEn: "However far you have gone, the door back is open.", reference: "39:53", arcAr: "التوبة", arcEn: "Repentance" },
  { day: 8, titleAr: "ادعوني", titleEn: "Call on Me", hookAr: "الدعاء مش آخر حل. ده أول باب.", hookEn: "Supplication is not the last resort. It is the first door.", reference: "40:60", arcAr: "الدعاء", arcEn: "Supplication" },
  { day: 9, titleAr: "سيئات تتبدل", titleEn: "Bad turned good", hookAr: "اللي رجع بصدق مبيخسرش اللي فات، بيتبدل له.", hookEn: "Whoever returns sincerely does not lose what passed; it is exchanged for him.", reference: "25:70", arcAr: "التوبة", arcEn: "Repentance" },
  { day: 10, titleAr: "سارعوا", titleEn: "Race", hookAr: "عشر أيام عدّت. السرعة هنا مش في الكلام.", hookEn: "Ten days have gone. The race here is not run with words.", reference: "3:133", arcAr: "الجود", arcEn: "Generosity" },
  { day: 11, titleAr: "زي الحبة", titleEn: "Like a seed", hookAr: "اللي بتديه مش بينقص، بيتبارك.", hookEn: "What you give is not lost; it grows.", reference: "2:261", arcAr: "الجود", arcEn: "Generosity" },
  { day: 12, titleAr: "مطعم السغبان", titleEn: "Feeding the hungry", hookAr: "الفطار اللي بتفطر بيه غيرك، هو اللي يفرق.", hookEn: "The iftar you give someone else is the one that matters.", reference: "90:14", arcAr: "الجود", arcEn: "Generosity" },
  { day: 13, titleAr: "كاظم الغيظ", titleEn: "Swallowing anger", hookAr: "أقوى حاجة في الصيام إنك تسكت وإنت قادر تتكلم.", hookEn: "The strongest thing in fasting is staying silent when you could speak.", reference: "3:134", arcAr: "الخلق", arcEn: "Character" },
  { day: 14, titleAr: "ادفع بالحسنى", titleEn: "Answer with what is better", hookAr: "اللي بيقابلك بوحشية، رد عليه بحاجة أحسن منها.", hookEn: "Whoever meets you harshly, answer with what is better.", reference: "41:34", arcAr: "الخلق", arcEn: "Character" },
  { day: 15, titleAr: "نص الشهر", titleEn: "Halfway", hookAr: "خلصت نص الشهر. راجع نفسك قبل ما يخلص كله.", hookEn: "Half the month is gone. Take stock before all of it is.", reference: "2:184", arcAr: "منتصف الشهر", arcEn: "Midpoint" },
  { day: 16, titleAr: "مع العسر يسر", titleEn: "With hardship, ease", hookAr: "الصعوبة مش نهاية الحكاية.", hookEn: "The hardship is not the end of the story.", reference: "94:5", arcAr: "الصبر", arcEn: "Patience" },
  { day: 17, titleAr: "توكل", titleEn: "Trust", hookAr: "خد بالأسباب، وسيب النتيجة للي مش بيسيب.", hookEn: "Take the means, and leave the outcome to the One who does not abandon.", reference: "65:3", arcAr: "الصبر", arcEn: "Patience" },
  { day: 18, titleAr: "الصبر والصلاة", titleEn: "Patience and prayer", hookAr: "حاجتين بس بيعينوا على اللي إنت فيه.", hookEn: "Two things carry you through what you are in.", reference: "2:45", arcAr: "الصبر", arcEn: "Patience" },
  { day: 19, titleAr: "الصلاة تنهى", titleEn: "Prayer forbids", hookAr: "الصلاة مش طقس. دي اللي بتمنعك.", hookEn: "Prayer is not a ritual. It is what stops you.", reference: "29:45", arcAr: "الصلاة", arcEn: "Prayer" },
  { day: 20, titleAr: "العشر الأواخر", titleEn: "The last ten", hookAr: "أعظم عشر ليالي في السنة بدأت.", hookEn: "The greatest ten nights of the year have begun.", reference: "97:1", arcAr: "العشر الأواخر", arcEn: "The last ten nights" },
  { day: 21, titleAr: "ليلة القدر", titleEn: "The Night of Decree", hookAr: "ليلة واحدة تساوي ألف شهر. مش عارف هي أنهي ليلة.", hookEn: "One night worth a thousand months, and you are not told which.", reference: "97:3", arcAr: "العشر الأواخر", arcEn: "The last ten nights" },
  { day: 22, titleAr: "سلام هي", titleEn: "Peace it is", hookAr: "من أول الليل لحد الفجر، سلام.", hookEn: "From the start of the night until dawn, peace.", reference: "97:5", arcAr: "العشر الأواخر", arcEn: "The last ten nights" },
  { day: 23, titleAr: "اللهم إنك عفو", titleEn: "You are Forgiving", hookAr: "أبسط دعاء في أعظم ليلة.", hookEn: "The simplest supplication for the greatest night.", reference: "97:1", arcAr: "العشر الأواخر", arcEn: "The last ten nights" },
  { day: 24, titleAr: "قيام الليل", titleEn: "Standing at night", hookAr: "الليل ساكت، وإنت لسه صاحي لله.", hookEn: "The night is quiet, and you are still awake for Him.", reference: "73:20", arcAr: "العشر الأواخر", arcEn: "The last ten nights" },
  { day: 25, titleAr: "اذكروا الله كثيرا", titleEn: "Remember Him often", hookAr: "ذكر كتير، مش ذكر ساعة.", hookEn: "Much remembrance, not a minute of it.", reference: "33:41", arcAr: "العشر الأواخر", arcEn: "The last ten nights" },
  { day: 26, titleAr: "ويؤثرون", titleEn: "They prefer others", hookAr: "الإيثار إنك تحتاج وتدي.", hookEn: "Preferring others means giving while you need it yourself.", reference: "59:9", arcAr: "العشر الأواخر", arcEn: "The last ten nights" },
  { day: 27, titleAr: "ليلة السابع والعشرين", titleEn: "The twenty-seventh", hookAr: "أرجى ليلة، وأكتر ليلة بيغلط فيها الناس بالاحتفال بدل القيام.", hookEn: "The most hoped-for night, and the one most often spent celebrating instead of standing.", reference: "97:1", arcAr: "العشر الأواخر", arcEn: "The last ten nights" },
  { day: 28, titleAr: "متقولش بكرة", titleEn: "Do not say tomorrow", hookAr: "الشهر بيخلص، والنية لسه ممكن تبدأ دلوقتي.", hookEn: "The month is ending, and the intention can still start now.", reference: "18:23", arcAr: "الختام", arcEn: "The close" },
  { day: 29, titleAr: "الزكاة", titleEn: "Zakat", hookAr: "فلوس بتطهر، مش بتقل.", hookEn: "Money that purifies, not money that shrinks.", reference: "2:110", arcAr: "الختام", arcEn: "The close" },
  { day: 30, titleAr: "بعد رمضان", titleEn: "After Ramadan", hookAr: "السؤال مش إنت صمت قد إيه، السؤال إنت هتفضل مين بعدين.", hookEn: "The question is not how much you fasted, but who you are afterwards.", reference: "2:183", arcAr: "الختام", arcEn: "The close" },
];

export function clipForDay(day: number): RamadanClipPlan | null {
  return RAMADAN_CLIP_PLAN.find((clip) => clip.day === day) ?? null;
}

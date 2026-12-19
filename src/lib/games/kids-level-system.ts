import type { GameDifficulty, GameId } from "@/lib/games/registry";

export const KIDS_LEVEL_COUNT = 30;

export type KidsLevelMeta = {
  index: number;
  number: number;
  id: string;
  titleAr: string;
  titleEn: string;
  subtitleAr: string;
  subtitleEn: string;
  seed: number;
  pace: number;
  density: number;
  pattern: number;
  palette: number;
};

const TITLES: Record<GameId, string[]> = {
  "zikr-runner": [
    "حديقة الذكر",
    "سوق الأمانة",
    "طريق المسجد",
    "وادي النجوم",
    "الفجر الهادئ",
    "البوابة الذهبية",
    "ممر النخيل",
    "درب الفوانيس",
    "جسر السلام",
    "ساحة النجوم",
    "وادي السكينة",
    "طريق النور",
  ],
  "zikr-memory": [
    "بطاقات البداية",
    "ممر المواقف",
    "حديقة التذكر",
    "مكتبة الذكر",
    "ساحة التركيز",
    "نجوم الذاكرة",
    "صندوق المواقف",
    "بستان التوافق",
    "مرآة الذاكرة",
    "تحدي الأزواج",
    "ممر الهدوء",
    "بوابة التذكر",
  ],
  "wudu-challenge": [
    "قطرة البداية",
    "مجرى الماء",
    "محطة النقاء",
    "حديقة الوضوء",
    "نافورة الهدوء",
    "ماء الفجر",
    "عين الماء",
    "جدول الخطوات",
    "واحة الطهارة",
    "طريق القطرات",
    "نهر الترتيب",
    "محطة الإتقان",
  ],
  "verse-puzzle": [
    "الكلمة الأولى",
    "درج الآية",
    "ممر الحروف",
    "ساحة الترتيب",
    "نور الكلمات",
    "بوابة الآية",
    "مكتبة الآيات",
    "طريق التلاوة",
    "جسر الكلمات",
    "ممر البيان",
    "ترتيب النور",
    "خاتمة السورة",
  ],
  "zikr-quiz": [
    "سؤال البداية",
    "محطة الفهم",
    "ممر المعرفة",
    "جولة التركيز",
    "اختبار النجوم",
    "تحدي المعنى",
    "مجلس المعرفة",
    "دليل الإجابة",
    "بوابة الأسئلة",
    "مسار التعلّم",
    "تحدي الذاكرة",
    "محطة الإتقان",
  ],
  "mosque-adventure": [
    "البوابة",
    "الساحة",
    "المكتبة",
    "الحديقة",
    "المئذنة",
    "بوابة النور",
    "ممر القباب",
    "ساحة التعاون",
    "طريق المعرفة",
    "حديقة المسجد",
    "ممر السلام",
    "رحلة العودة",
  ],
  "zikr-road": [
    "طريق البداية",
    "طريق السوق",
    "طريق المسجد",
    "طريق النجوم",
    "طريق الفجر",
    "الطريق الذهبي",
    "منعطف الأمانة",
    "جسر الصداقة",
    "مسار التعاون",
    "درب الفوانيس",
    "طريق الواحة",
    "بوابة الوصول",
  ],
  "zikr-jump": [
    "أول خطوة",
    "حديقة النجوم",
    "الساحة الهادئة",
    "سماء واسعة",
    "طريق الهلال",
    "الخاتمة الذهبية",
    "منصة الأمان",
    "قفزة الواحة",
    "ممر السحاب",
    "جسر النجوم",
    "سماء الفجر",
    "منصة الوصول",
  ],
  "good-deeds": [
    "مساعدة صغيرة",
    "كلمة طيبة",
    "ترتيب المكان",
    "مشاركة جميلة",
    "مسار التعاون",
    "صندوق الخير",
    "ابتسامة صديق",
    "يد العون",
    "هدية بسيطة",
    "ساحة التطوع",
    "فريق الخير",
    "حديقة العطاء",
  ],
  "hilal-fly": [
    "حديقة القمر",
    "سماء فضية",
    "ليل الفوانيس",
    "المدينة الهادئة",
    "طريق النجوم",
    "الفجر الذهبي",
    "غيمة بيضاء",
    "سماء الواحة",
    "ممر الهلال",
    "نجمة المساء",
    "طريق السكينة",
    "بوابة الفجر",
  ],
  "mosque-cleanup": [
    "ركن الكتب",
    "ركن الضوء",
    "ركن اللعب",
    "ركن النباتات",
    "الساحة",
    "قاعة الترتيب",
    "ممر النظافة",
    "سلة الفرز",
    "حديقة الأزهار",
    "ركن الأدوات",
    "فريق الترتيب",
    "مركز العناية",
  ],
  "letter-lab": [
    "حرف البداية",
    "ألوان الحروف",
    "رف الحروف",
    "ممر الأبجدية",
    "بطاقات صغيرة",
    "مختبر الأصوات",
    "حديقة الكلمات",
    "تحدي التركيز",
    "ساحة القراءة",
    "بوابة الحروف",
    "نجوم اللغة",
    "محطة الإتقان",
  ],
  "zikr-coloring": [
    "لوحة البداية",
    "هلال صغير",
    "حديقة هادئة",
    "نجمة مضيئة",
    "قبة المسجد",
    "سماء الفجر",
    "ألوان الواحة",
    "ممر الزخارف",
    "لوحة النجوم",
    "بستان الألوان",
    "شروق هادئ",
    "معرض الإبداع",
  ],
  "alexandria-taxi": [
    "بداية الكورنيش",
    "محطة الرمل",
    "المنشية",
    "الأنفوشي",
    "قلعة قايتباي",
    "سيدي جابر",
    "سبورتنج",
    "سموحة",
    "سيدي بشر",
    "ستانلي",
    "المعمورة",
    "طريق العودة",
  ],
};
function hashSeed(gameId: GameId, difficulty: GameDifficulty, index: number) {
  let value = 2166136261;
  const input = gameId + ":" + difficulty + ":" + index;
  for (const ch of input) value = Math.imul(value ^ ch.charCodeAt(0), 16777619);
  return value >>> 0;
}

function rng(seed: number) {
  let state = seed || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function getKidsLevelMeta(
  gameId: GameId,
  difficulty: GameDifficulty,
  levelIndex: number
): KidsLevelMeta {
  const index = Math.max(
    0,
    Math.min(KIDS_LEVEL_COUNT - 1, Math.floor(levelIndex))
  );
  const seed = hashSeed(gameId, difficulty, index);
  const random = rng(seed);
  const difficultyBoost =
    difficulty === "easy" ? 0 : difficulty === "normal" ? 0.12 : 0.24;
  return {
    index,
    number: index + 1,
    id: gameId + "-" + difficulty + "-" + String(index + 1).padStart(2, "0"),
    titleAr:
      TITLES[gameId][index % TITLES[gameId].length] +
      " " +
      new Intl.NumberFormat("ar-EG", { maximumFractionDigits: 0 }).format(index + 1),
    titleEn: "Level " + (index + 1),
    // A level's subtitle is authored or absent. It used to be assembled here by
    // concatenating a letter name chosen by the level number - "مرحلة مختلفة بنمط باء" -
    // which is not a wrong sentence, it is a meaningless one, shown to a child as
    // instruction. The first level keeps its authored line; every other level says nothing,
    // because nothing written for it exists yet. And the "final level" branch that used to
    // sit here read the shared thirty-level constant, so it called level 30 the last level of
    // games that can only produce five.
    subtitleAr: index === 0 ? "ابدأ بهدوء وتعرّف على طريقة اللعب." : "",
    subtitleEn: index === 0 ? "Start calmly and learn how the game works." : "",
    seed,
    pace: 0.92 + difficultyBoost + index * 0.018 + random() * 0.08,
    density:
      0.86 + difficultyBoost * 0.7 + (index % 9) * 0.055 + random() * 0.08,
    pattern: Math.floor(random() * 8),
    palette: Math.floor(random() * 12),
  };
}

export function getKidsLevelSet(
  gameId: GameId,
  difficulty: GameDifficulty
): KidsLevelMeta[] {
  return Array.from({ length: KIDS_LEVEL_COUNT }, (_, index) =>
    getKidsLevelMeta(gameId, difficulty, index)
  );
}

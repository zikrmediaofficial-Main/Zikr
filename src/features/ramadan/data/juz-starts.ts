/**
 * Where each juz begins, so the khatmah plan can say what the reader is opening
 * today instead of only a number.
 *
 * Generated from content/tafsir/juz-ayahs.json (the same reading data the mushaf
 * and the tafsir pages use), not typed from memory: the first ayah of each juz
 * and its surah name are read straight out of that file.
 * Regenerate with scripts/generate-ramadan-juz-starts.mjs after the juz data changes.
 */
export interface JuzStart {
  juz: number;
  surahId: number;
  surahName: string;
  ayah: number;
}

export const JUZ_STARTS: readonly JuzStart[] = [
  { juz: 1, surahId: 1, surahName: "الفاتحة", ayah: 1 },
  { juz: 2, surahId: 2, surahName: "البقرة", ayah: 142 },
  { juz: 3, surahId: 2, surahName: "البقرة", ayah: 253 },
  { juz: 4, surahId: 3, surahName: "آل عمران", ayah: 93 },
  { juz: 5, surahId: 4, surahName: "النساء", ayah: 24 },
  { juz: 6, surahId: 4, surahName: "النساء", ayah: 148 },
  { juz: 7, surahId: 5, surahName: "المائدة", ayah: 82 },
  { juz: 8, surahId: 6, surahName: "الأنعام", ayah: 111 },
  { juz: 9, surahId: 7, surahName: "الأعراف", ayah: 88 },
  { juz: 10, surahId: 8, surahName: "الأنفال", ayah: 41 },
  { juz: 11, surahId: 9, surahName: "التوبة", ayah: 93 },
  { juz: 12, surahId: 11, surahName: "هود", ayah: 6 },
  { juz: 13, surahId: 12, surahName: "يوسف", ayah: 53 },
  { juz: 14, surahId: 15, surahName: "الحجر", ayah: 1 },
  { juz: 15, surahId: 17, surahName: "الإسراء", ayah: 1 },
  { juz: 16, surahId: 18, surahName: "الكهف", ayah: 75 },
  { juz: 17, surahId: 21, surahName: "الأنبياء", ayah: 1 },
  { juz: 18, surahId: 23, surahName: "المؤمنون", ayah: 1 },
  { juz: 19, surahId: 25, surahName: "الفرقان", ayah: 21 },
  { juz: 20, surahId: 27, surahName: "النمل", ayah: 56 },
  { juz: 21, surahId: 29, surahName: "العنكبوت", ayah: 46 },
  { juz: 22, surahId: 33, surahName: "الأحزاب", ayah: 31 },
  { juz: 23, surahId: 36, surahName: "يس", ayah: 28 },
  { juz: 24, surahId: 39, surahName: "الزمر", ayah: 32 },
  { juz: 25, surahId: 41, surahName: "فصلت", ayah: 47 },
  { juz: 26, surahId: 46, surahName: "الأحقاف", ayah: 1 },
  { juz: 27, surahId: 51, surahName: "الذاريات", ayah: 31 },
  { juz: 28, surahId: 58, surahName: "المجادلة", ayah: 1 },
  { juz: 29, surahId: 67, surahName: "الملك", ayah: 1 },
  { juz: 30, surahId: 78, surahName: "النبأ", ayah: 1 },
];

const BY_JUZ = new Map(JUZ_STARTS.map((entry) => [entry.juz, entry]));

export function juzStart(juz: number): JuzStart | null {
  return BY_JUZ.get(juz) ?? null;
}

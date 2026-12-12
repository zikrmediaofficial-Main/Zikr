/**
 * The 27 governorates of Egypt, as the Ramadan section needs them.
 *
 * `prayerCity` is the city string handed to the prayer-times provider (Aladhan,
 * through /api/prayer-times). Every one of the 27 Arabic names below was called
 * against the provider on 2026-12-12 and came back with timings and the
 * Africa/Cairo zone, and the returned times differed by latitude as they should
 * (Alexandria 16:59 maghrib against Aswan 17:02 that day). The English spellings
 * of two of them did not resolve to the right place, which is why the Arabic city
 * name is what the app sends: "Arish" came back with Zagazig's sunset and
 * "Kharga" with Tanta's.
 *
 * `stationId` is the governorate's own public stream, when one exists and was
 * verified to play. It is null everywhere today: the National Media Authority
 * publishes its national radio and TV streams (see ramadan-streams.ts) but no
 * public stream for the regional stations (الإسكندرية، الدلتا، القناة، شمال وجنوب
 * الصعيد، مطروح، سيناء). The section falls back to Quran radio for those, as the
 * brief requires, and the UI says so rather than showing a dead button.
 */

export type RamadanRegion = "greater-cairo" | "alexandria" | "delta" | "canal" | "upper-egypt" | "frontier";

export interface RamadanGovernorate {
  id: string;
  nameAr: string;
  nameEn: string;
  /** City name the prayer-times provider resolves inside Egypt. */
  prayerCity: string;
  region: RamadanRegion;
  /** Verified public stream of the governorate's own station, or null. */
  stationId: string | null;
}

export const RAMADAN_REGION_LABELS: Record<RamadanRegion, { ar: string; en: string }> = {
  "greater-cairo": { ar: "القاهرة الكبرى", en: "Greater Cairo" },
  alexandria: { ar: "الإسكندرية", en: "Alexandria" },
  delta: { ar: "الدلتا", en: "The Delta" },
  canal: { ar: "مدن القناة", en: "Canal cities" },
  "upper-egypt": { ar: "الصعيد", en: "Upper Egypt" },
  frontier: { ar: "المحافظات الحدودية", en: "Frontier governorates" },
};

export const RAMADAN_GOVERNORATES: readonly RamadanGovernorate[] = [
  { id: "cairo", nameAr: "القاهرة", nameEn: "Cairo", prayerCity: "القاهرة", region: "greater-cairo", stationId: null },
  { id: "giza", nameAr: "الجيزة", nameEn: "Giza", prayerCity: "الجيزة", region: "greater-cairo", stationId: null },
  { id: "qalyubia", nameAr: "القليوبية", nameEn: "Qalyubia", prayerCity: "بنها", region: "greater-cairo", stationId: null },
  { id: "alexandria", nameAr: "الإسكندرية", nameEn: "Alexandria", prayerCity: "الإسكندرية", region: "alexandria", stationId: null },
  { id: "beheira", nameAr: "البحيرة", nameEn: "Beheira", prayerCity: "دمنهور", region: "delta", stationId: null },
  { id: "kafr-el-sheikh", nameAr: "كفر الشيخ", nameEn: "Kafr el-Sheikh", prayerCity: "كفر الشيخ", region: "delta", stationId: null },
  { id: "gharbia", nameAr: "الغربية", nameEn: "Gharbia", prayerCity: "طنطا", region: "delta", stationId: null },
  { id: "monufia", nameAr: "المنوفية", nameEn: "Monufia", prayerCity: "شبين الكوم", region: "delta", stationId: null },
  { id: "dakahlia", nameAr: "الدقهلية", nameEn: "Dakahlia", prayerCity: "المنصورة", region: "delta", stationId: null },
  { id: "damietta", nameAr: "دمياط", nameEn: "Damietta", prayerCity: "دمياط", region: "delta", stationId: null },
  { id: "sharqia", nameAr: "الشرقية", nameEn: "Sharqia", prayerCity: "الزقازيق", region: "delta", stationId: null },
  { id: "port-said", nameAr: "بورسعيد", nameEn: "Port Said", prayerCity: "بورسعيد", region: "canal", stationId: null },
  { id: "ismailia", nameAr: "الإسماعيلية", nameEn: "Ismailia", prayerCity: "الإسماعيلية", region: "canal", stationId: null },
  { id: "suez", nameAr: "السويس", nameEn: "Suez", prayerCity: "السويس", region: "canal", stationId: null },
  { id: "north-sinai", nameAr: "شمال سيناء", nameEn: "North Sinai", prayerCity: "العريش", region: "frontier", stationId: null },
  { id: "south-sinai", nameAr: "جنوب سيناء", nameEn: "South Sinai", prayerCity: "الطور", region: "frontier", stationId: null },
  { id: "matrouh", nameAr: "مطروح", nameEn: "Matrouh", prayerCity: "مرسى مطروح", region: "frontier", stationId: null },
  { id: "red-sea", nameAr: "البحر الأحمر", nameEn: "Red Sea", prayerCity: "الغردقة", region: "frontier", stationId: null },
  { id: "new-valley", nameAr: "الوادي الجديد", nameEn: "New Valley", prayerCity: "الخارجة", region: "frontier", stationId: null },
  { id: "fayoum", nameAr: "الفيوم", nameEn: "Fayoum", prayerCity: "الفيوم", region: "upper-egypt", stationId: null },
  { id: "beni-suef", nameAr: "بني سويف", nameEn: "Beni Suef", prayerCity: "بني سويف", region: "upper-egypt", stationId: null },
  { id: "minya", nameAr: "المنيا", nameEn: "Minya", prayerCity: "المنيا", region: "upper-egypt", stationId: null },
  { id: "asyut", nameAr: "أسيوط", nameEn: "Asyut", prayerCity: "أسيوط", region: "upper-egypt", stationId: null },
  { id: "sohag", nameAr: "سوهاج", nameEn: "Sohag", prayerCity: "سوهاج", region: "upper-egypt", stationId: null },
  { id: "qena", nameAr: "قنا", nameEn: "Qena", prayerCity: "قنا", region: "upper-egypt", stationId: null },
  { id: "luxor", nameAr: "الأقصر", nameEn: "Luxor", prayerCity: "الأقصر", region: "upper-egypt", stationId: null },
  { id: "aswan", nameAr: "أسوان", nameEn: "Aswan", prayerCity: "أسوان", region: "upper-egypt", stationId: null },
];

export const DEFAULT_GOVERNORATE_ID = "cairo";

const BY_ID = new Map(RAMADAN_GOVERNORATES.map((governorate) => [governorate.id, governorate]));

/**
 * Egypt has 27 governorates, and the section offers every one of them. A table that
 * loses one, or a default that stops existing, is a broken build rather than a page
 * that quietly shows a countdown for nowhere.
 */
if (RAMADAN_GOVERNORATES.length !== 27) {
  throw new Error(`ramadan: expected 27 governorates, found ${RAMADAN_GOVERNORATES.length}`);
}
if (BY_ID.size !== RAMADAN_GOVERNORATES.length) {
  throw new Error("ramadan: two governorates share an id");
}
if (!BY_ID.has(DEFAULT_GOVERNORATE_ID)) {
  throw new Error(`ramadan: the default governorate "${DEFAULT_GOVERNORATE_ID}" is not in the table`);
}

export function findGovernorate(id: string | null | undefined): RamadanGovernorate | null {
  if (!id) return null;
  return BY_ID.get(id) ?? null;
}

/** The countdown has no meaning without a governorate, so a missing one throws. */
export function requireGovernorate(id: string | null | undefined): RamadanGovernorate {
  const governorate = findGovernorate(id);
  if (!governorate) {
    throw new Error(`ramadan: no governorate for "${id ?? ""}", so the countdown cannot be rendered`);
  }
  return governorate;
}

export function governorateName(governorate: RamadanGovernorate, isEnglish: boolean): string {
  return isEnglish ? governorate.nameEn : governorate.nameAr;
}

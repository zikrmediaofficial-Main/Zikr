/**
 * Egypt's 27 governorates, for the one location choice the site asks for.
 *
 * A governorate is not a new location source: picking one writes the same saved
 * prayer location (prayer_locations) that the geolocation button and the city
 * search already write, so prayer times, the qibla direction and the adhan
 * alerts all keep reading one row instead of two.
 *
 * Coordinates are each governorate capital's city centre, read from OpenStreetMap
 * through Nominatim on 2026-12-12 (one query per capital, accept-language=ar,
 * every result inside Egypt's bounding box). The capital is where the governorate
 * seat is, and the times a reader expects from a governorate are the seat's times.
 * Cairo and Alexandria were cross-checked against the coordinates the site's
 * prayer provider resolves for those city names.
 */
export type Governorate = {
  id: string;
  nameAr: string;
  nameEn: string;
  latitude: number;
  longitude: number;
};

export const GOVERNORATES: readonly Governorate[] = [
  { id: "cairo", nameAr: "القاهرة", nameEn: "Cairo", latitude: 30.0444, longitude: 31.2357 },
  { id: "giza", nameAr: "الجيزة", nameEn: "Giza", latitude: 29.9871, longitude: 31.2118 },
  { id: "alexandria", nameAr: "الإسكندرية", nameEn: "Alexandria", latitude: 31.1992, longitude: 29.8952 },
  { id: "qalyubia", nameAr: "بنها", nameEn: "Banha", latitude: 30.4625, longitude: 31.1841 },
  { id: "sharqia", nameAr: "الزقازيق", nameEn: "Zagazig", latitude: 30.5853, longitude: 31.5035 },
  { id: "dakahlia", nameAr: "المنصورة", nameEn: "Mansoura", latitude: 31.0376, longitude: 31.3865 },
  { id: "gharbia", nameAr: "طنطا", nameEn: "Tanta", latitude: 30.7834, longitude: 30.9983 },
  { id: "monufia", nameAr: "شبين الكوم", nameEn: "Shebin El Kom", latitude: 30.5545, longitude: 31.0098 },
  { id: "beheira", nameAr: "دمنهور", nameEn: "Damanhour", latitude: 31.0375, longitude: 30.4711 },
  { id: "kafr-el-sheikh", nameAr: "كفر الشيخ", nameEn: "Kafr El Sheikh", latitude: 31.3815, longitude: 30.8514 },
  { id: "damietta", nameAr: "دمياط", nameEn: "Damietta", latitude: 31.4167, longitude: 31.8214 },
  { id: "port-said", nameAr: "بورسعيد", nameEn: "Port Said", latitude: 31.2632, longitude: 32.3055 },
  { id: "ismailia", nameAr: "الإسماعيلية", nameEn: "Ismailia", latitude: 30.6044, longitude: 32.2771 },
  { id: "suez", nameAr: "السويس", nameEn: "Suez", latitude: 29.9745, longitude: 32.5371 },
  { id: "north-sinai", nameAr: "العريش", nameEn: "Arish", latitude: 31.1515, longitude: 33.8311 },
  { id: "south-sinai", nameAr: "الطور", nameEn: "El Tor", latitude: 28.2417, longitude: 33.6236 },
  { id: "beni-suef", nameAr: "بني سويف", nameEn: "Beni Suef", latitude: 29.073, longitude: 31.0983 },
  { id: "fayoum", nameAr: "الفيوم", nameEn: "Fayoum", latitude: 29.3074, longitude: 30.84 },
  { id: "minya", nameAr: "المنيا", nameEn: "Minya", latitude: 28.2125, longitude: 30.9124 },
  { id: "asyut", nameAr: "أسيوط", nameEn: "Asyut", latitude: 27.1833, longitude: 31.1854 },
  { id: "sohag", nameAr: "سوهاج", nameEn: "Sohag", latitude: 26.7625, longitude: 32.091 },
  { id: "qena", nameAr: "قنا", nameEn: "Qena", latitude: 26.2408, longitude: 32.9084 },
  { id: "luxor", nameAr: "الأقصر", nameEn: "Luxor", latitude: 25.7021, longitude: 32.6472 },
  { id: "aswan", nameAr: "أسوان", nameEn: "Aswan", latitude: 24.0911, longitude: 32.8973 },
  { id: "red-sea", nameAr: "الغردقة", nameEn: "Hurghada", latitude: 27.2226, longitude: 33.8307 },
  { id: "new-valley", nameAr: "الخارجة", nameEn: "Kharga", latitude: 25.4419, longitude: 30.5581 },
  { id: "matruh", nameAr: "مرسى مطروح", nameEn: "Marsa Matruh", latitude: 31.3529, longitude: 27.2395 },
];

export const DEFAULT_GOVERNORATE_ID = "cairo";

export function findGovernorate(id: string | null | undefined): Governorate | null {
  if (!id) return null;
  return GOVERNORATES.find((governorate) => governorate.id === id) ?? null;
}

/** Match a saved city name back to a governorate, so the picker shows the right one. */
export function findGovernorateByCity(city: string | null | undefined): Governorate | null {
  const value = city?.trim();
  if (!value) return null;
  return (
    GOVERNORATES.find(
      (governorate) =>
        governorate.nameAr === value || governorate.nameEn.toLowerCase() === value.toLowerCase(),
    ) ?? null
  );
}

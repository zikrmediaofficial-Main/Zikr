/**
 * Arabic-Indic digits for Arabic copy, without the reading data.
 *
 * These lived in tafsir-juz.ts, which reads the juz bundle from disk during the prerender. Client
 * components need the digits and must not pull a filesystem read into their bundle, so the digits
 * live here and tafsir-juz.ts re-exports them for the server side.
 */
export function toArabicDigits(value: number | string): string {
  return String(value).replace(/[0-9]/g, (digit) => "٠١٢٣٤٥٦٧٨٩"[Number(digit)]);
}

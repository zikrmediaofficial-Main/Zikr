/**
 * The recitations a Quran film may be built from, and nothing else.
 *
 * Two sources exist and they answer different questions:
 *
 * - The bundled CC0 set (Aaqib Azeez, public/audio/quran) is chapter-level, so it can only
 *   film a whole short surah. It is the default and needs no network.
 * - The Quran Foundation per-ayah source is the only way to film a single verse, because the
 *   bundled chapters carry no ayah timings and a verse cannot be sliced out of one.
 *
 * The Foundation grant is narrow and the conditions are part of it, not advice: credit the
 * Foundation and the reciter wherever the audio plays, do not rehost the audio, and keep a
 * downloaded file no longer than seven days. Alafasy is deliberately absent - his performance
 * is what the Foundation terms do not license, and his claimant has already blocked one film
 * and claimed another.
 *
 * A URL is only approved if it is built by this module. Nothing downstream may accept a
 * recitation URL from a row, a request or an admin form: that is how a rejected source gets
 * back in, which is exactly what happened before.
 */

export type ApprovedPerAyahRecitation = {
  /** The register entry this source is recorded under. */
  id: string;
  /** The reciter code a request carries for this source. */
  reciterCode: string;
  nameAr: string;
  nameEn: string;
  host: string;
  pathPrefix: string;
  licence: string;
  /** The credit the licence requires wherever the audio plays. */
  creditLine: string;
};

export const QURAN_FOUNDATION_ABDULBASET: ApprovedPerAyahRecitation = {
  id: "quranfoundation-abdulbasit",
  reciterCode: "AbdulBasetMurattal",
  nameAr: "عبد الباسط عبد الصمد (مرتل)",
  nameEn: "Abdul Basit Abdus Samad (Murattal)",
  host: "verses.quran.com",
  pathPrefix: "/AbdulBaset/Murattal/mp3",
  licence: "Quran Foundation developer terms, 2026-11-20",
  creditLine: "تلاوة: عبد الباسط عبد الصمد · المصدر: Quran Foundation",
};

export const APPROVED_PER_AYAH_RECITATIONS: readonly ApprovedPerAyahRecitation[] = [
  QURAN_FOUNDATION_ABDULBASET,
];

/** The approved per-ayah source a request names, or null when it names none of them. */
export function approvedPerAyahRecitationFor(reciterCode: unknown): ApprovedPerAyahRecitation | null {
  const wanted = typeof reciterCode === "string" ? reciterCode.trim() : "";
  if (!wanted) return null;
  return APPROVED_PER_AYAH_RECITATIONS.find((entry) => entry.reciterCode === wanted) ?? null;
}

/** `SSSAAA.mp3`, both zero-padded to three digits, as the Foundation source names its files. */
export function approvedAyahFileName(surahId: number, ayahNumber: number): string {
  return String(surahId).padStart(3, "0") + String(ayahNumber).padStart(3, "0") + ".mp3";
}

/**
 * The URL for one ayah on an approved source, or null when the request names no approved one.
 *
 * Null is the refusal, not a fallback: a caller with no approved source must refuse the film
 * rather than reach for whichever CDN is nearest.
 */
export function approvedAyahAudioUrl(
  surahId: number,
  ayahNumber: number,
  reciterCode: unknown,
): string | null {
  const entry = approvedPerAyahRecitationFor(reciterCode);
  if (!entry) return null;
  if (!Number.isInteger(surahId) || surahId < 1 || surahId > 114) return null;
  if (!Number.isInteger(ayahNumber) || ayahNumber < 1) return null;
  return `https://${entry.host}${entry.pathPrefix}/${approvedAyahFileName(surahId, ayahNumber)}`;
}

/**
 * Whether a URL is one this module would have built. Used at fetch time as well as at
 * dispatch, so a row edited by hand cannot point a render at an unapproved source.
 */
export function isApprovedAyahAudioUrl(value: unknown): boolean {
  if (typeof value !== "string" || !value.trim()) return false;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.port) {
    return false;
  }
  return APPROVED_PER_AYAH_RECITATIONS.some(
    (entry) => url.hostname === entry.host && url.pathname.startsWith(entry.pathPrefix + "/"),
  );
}

/** The credit the licence requires for a source, or an empty string when there is none to give. */
export function approvedRecitationCredit(reciterCode: unknown): string {
  return approvedPerAyahRecitationFor(reciterCode)?.creditLine ?? "";
}

/** The reciter code a URL belongs to, or null when no approved source built it. */
export function approvedReciterCodeForUrl(value: unknown): string | null {
  if (!isApprovedAyahAudioUrl(value)) return null;
  const url = new URL(String(value).trim());
  const entry = APPROVED_PER_AYAH_RECITATIONS.find(
    (candidate) => url.hostname === candidate.host && url.pathname.startsWith(candidate.pathPrefix + "/"),
  );
  return entry?.reciterCode ?? null;
}

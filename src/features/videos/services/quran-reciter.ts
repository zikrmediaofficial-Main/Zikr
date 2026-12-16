/**
 * Quran videos use a verified human recitation, never TTS. Each reciter below was
 * checked against the live per-ayah CDN on 2026-12-02: every entry answers 206 for
 * a spread of ayahs (1:1, 2:255, 4:10, 18:1, 55:1, 78:1, 114:6), so the file for a
 * displayed verse always exists. Reciters whose per-ayah audio could not be found
 * are not listed at all rather than left to fail at render time.
 *
 * Two CDNs are in use, both free and attribution-friendly:
 * - verses.quran.com (Quran.com per-ayah audio)
 * - mirrors.quranicaudio.com/everyayah (QuranicAudio per-ayah mirror)
 * Both name files SSSAAA.mp3 (zero-padded surah then ayah).
 */

/**
 * Sources a stored row may carry. The two CDNs are read-only history: rows written before the
 * CC0 swap still name them, and the rights record rejects both. Nothing new may be stamped with
 * one, which is what WritableQuranReciterSource exists to enforce at the type level.
 */
export type LegacyQuranReciterSource = "verses.quran.com" | "mirrors.quranicaudio.com";
export type WritableQuranReciterSource = "wikimedia-commons-bundled" | "quranfoundation-verses";
export type QuranReciterSource = LegacyQuranReciterSource | WritableQuranReciterSource;

export type QuranVideoReciter = {
  code: string;
  nameAr: string;
  nameEn: string;
  baseUrl: string;
  source: QuranReciterSource;
};

/**
 * The source to stamp on a new row. A legacy reciter reaching a write is a programming error,
 * not a data condition: the only recitation the quran slot may publish is the bundled CC0 set,
 * so this returns that literal or refuses. Typed as the writable literal rather than the union,
 * because a union would let the next caller stamp "verses.quran.com" and still compile.
 */
export function writableQuranReciterSource(reciter: QuranVideoReciter): WritableQuranReciterSource {
  if (reciter.source !== "wikimedia-commons-bundled" && reciter.source !== "quranfoundation-verses") {
    throw new Error(
      `Refusing to write reciter source "${reciter.source}" on a new video row. ` +
      `Only the bundled CC0 recitation may be published; ${reciter.code} is legacy read-only history.`,
    );
  }
  return reciter.source;
}

export const QURAN_VIDEO_RECITERS: readonly QuranVideoReciter[] = [
  {
    code: "Alafasy",
    nameAr: "مشاري راشد العفاسي",
    nameEn: "Mishary Rashid Alafasy",
    baseUrl: "https://verses.quran.com/Alafasy/mp3",
    source: "verses.quran.com",
  },
  {
    code: "AbdulBasetMurattal",
    nameAr: "عبد الباسط عبد الصمد (مرتل)",
    nameEn: "Abdul Basit Abdus Samad (Murattal)",
    baseUrl: "https://verses.quran.com/AbdulBaset/Murattal/mp3",
    // Writable, unlike the other CDN entries: the Quran Foundation developer terms grant this
    // use for this recitation by name (credit, no rehost, files kept no longer than seven days).
    source: "quranfoundation-verses",
  },
  {
    code: "MinshawiMurattal",
    nameAr: "محمد صديق المنشاوي (مرتل)",
    nameEn: "Mohamed Siddiq El-Minshawi (Murattal)",
    baseUrl: "https://verses.quran.com/Minshawi/Murattal/mp3",
    source: "verses.quran.com",
  },
  {
    code: "Sudais",
    nameAr: "عبد الرحمن السديس",
    nameEn: "Abdurrahman As-Sudais",
    baseUrl: "https://verses.quran.com/Sudais/mp3",
    source: "verses.quran.com",
  },
  {
    code: "Shuraym",
    nameAr: "سعود الشريم",
    nameEn: "Saud Al-Shuraim",
    baseUrl: "https://verses.quran.com/Shuraym/mp3",
    source: "verses.quran.com",
  },
  {
    code: "Husary",
    nameAr: "محمود خليل الحصري",
    nameEn: "Mahmoud Khalil Al-Husary",
    baseUrl: "https://mirrors.quranicaudio.com/everyayah/Husary_64kbps",
    source: "mirrors.quranicaudio.com",
  },
  {
    code: "Shatri",
    nameAr: "أبو بكر الشاطري",
    nameEn: "Abu Bakr Al-Shatri",
    baseUrl: "https://verses.quran.com/Shatri/mp3",
    source: "verses.quran.com",
  },
  {
    code: "Ghamdi",
    nameAr: "سعد الغامدي",
    nameEn: "Saad Al-Ghamdi",
    baseUrl: "https://mirrors.quranicaudio.com/everyayah/Ghamadi_40kbps",
    source: "mirrors.quranicaudio.com",
  },
  {
    code: "Ayyoub",
    nameAr: "محمد أيوب",
    nameEn: "Muhammad Ayyoub",
    baseUrl: "https://mirrors.quranicaudio.com/everyayah/Muhammad_Ayyoub_128kbps",
    source: "mirrors.quranicaudio.com",
  },
  {
    code: "Hudhaify",
    nameAr: "علي الحذيفي",
    nameEn: "Ali Al-Hudhaify",
    baseUrl: "https://mirrors.quranicaudio.com/everyayah/Hudhaify_128kbps",
    source: "mirrors.quranicaudio.com",
  },
  {
    code: "Rifai",
    nameAr: "هاني الرفاعي",
    nameEn: "Hani Ar-Rifai",
    baseUrl: "https://verses.quran.com/Rifai/mp3",
    source: "verses.quran.com",
  },
  {
    code: "Tablawi",
    nameAr: "محمد الطبلاوي",
    nameEn: "Mohamed Al-Tablawi",
    baseUrl: "https://mirrors.quranicaudio.com/everyayah/Mohammad_al_Tablaway_128kbps",
    source: "mirrors.quranicaudio.com",
  },
  {
    code: "AbdulBasetMujawwad",
    nameAr: "عبد الباسط عبد الصمد (مجود)",
    nameEn: "Abdul Basit Abdus Samad (Mujawwad)",
    baseUrl: "https://verses.quran.com/AbdulBaset/Mujawwad/mp3",
    source: "verses.quran.com",
  },
  {
    code: "MinshawiMujawwad",
    nameAr: "محمد صديق المنشاوي (مجود)",
    nameEn: "Mohamed Siddiq El-Minshawi (Mujawwad)",
    baseUrl: "https://verses.quran.com/Minshawi/Mujawwad/mp3",
    source: "verses.quran.com",
  },
  {
    // The recitation the quran video category actually uses. It is chapter-level and it
    // lives in this repository under public/audio/quran, so its base is a scheme rather
    // than a host: see features/videos/services/bundled-quran-audio.ts. The credit, the
    // licence and the file list all come from there.
    code: "AaqibAzeez",
    nameAr: "عاقب عزيز",
    nameEn: "Aaqib Azeez",
    baseUrl: "bundled-quran://surah",
    source: "wikimedia-commons-bundled",
  },
];

export const DEFAULT_QURAN_VIDEO_RECITER = "Alafasy";

export function resolveQuranVideoReciter(code: unknown): QuranVideoReciter {
  const wanted = typeof code === "string" ? code.trim() : "";
  return (
    QURAN_VIDEO_RECITERS.find((reciter) => reciter.code === wanted) ??
    QURAN_VIDEO_RECITERS.find((reciter) => reciter.code === DEFAULT_QURAN_VIDEO_RECITER)!
  );
}

/**
 * Consecutive Quran videos must not repeat a voice: the next reciter is the one
 * after the last reciter actually used, so a batch walks the whole verified list
 * and a single video never changes voice on its own.
 */
export function pickNextQuranReciter(lastReciterCode: unknown): QuranVideoReciter {
  const last = typeof lastReciterCode === "string" ? lastReciterCode.trim() : "";
  const index = QURAN_VIDEO_RECITERS.findIndex((reciter) => reciter.code === last);
  if (index === -1) return QURAN_VIDEO_RECITERS[0];
  return QURAN_VIDEO_RECITERS[(index + 1) % QURAN_VIDEO_RECITERS.length];
}

/** The ayah file name is the zero-padded surah then ayah, e.g. 001001.mp3. */
export function quranAyahAudioUrl(reciter: QuranVideoReciter, surahId: number, ayahNumber: number): string {
  if (!Number.isSafeInteger(surahId) || surahId < 1 || surahId > 114) {
    throw new RangeError("Quran surah id must be between 1 and 114.");
  }
  if (!Number.isSafeInteger(ayahNumber) || ayahNumber < 1 || ayahNumber > 286) {
    throw new RangeError("Quran ayah number must be between 1 and 286.");
  }
  if (reciter.source === "wikimedia-commons-bundled") {
    throw new Error(
      "The bundled recitation has chapter files, not per-ayah files: call bundledQuranAudioUrl(surahId) " +
      "from features/videos/services/bundled-quran-audio.ts instead of building an ayah URL.",
    );
  }
  const file = String(surahId).padStart(3, "0") + String(ayahNumber).padStart(3, "0") + ".mp3";
  return reciter.baseUrl.replace(/\/$/, "") + "/" + file;
}

/**
 * The Arabic name for a reciter code, matched without case. Database rows store the
 * code in lower case ("alafasy") while the catalogue uses the CDN spelling
 * ("Alafasy"), so a case-sensitive lookup misses and the code itself ends up in an
 * Arabic sentence. Returns null when the code is not in the verified catalogue.
 */
export function quranReciterArabicNameForCode(code: unknown): string | null {
  const wanted = typeof code === "string" ? code.trim().toLowerCase() : "";
  if (!wanted) return null;
  return QURAN_VIDEO_RECITERS.find((reciter) => reciter.code.toLowerCase() === wanted)?.nameAr ?? null;
}

/**
 * The attribution line that reaches the on-screen source card and the published caption.
 * The name is taken from the verified catalogue for the configured code first, because
 * that is the audio actually attached, then from the catalogue row, then from the
 * database label. A bare code is never printed: it is a Latin slug such as "alafasy"
 * and this is an Arabic sentence.
 */
export function quranVideoReciterLabel(input: {
  configuredCode?: string;
  databaseName?: unknown;
  databaseCode?: unknown;
}): string {
  const name =
    quranReciterArabicNameForCode(input.configuredCode) ||
    quranReciterArabicNameForCode(input.databaseCode) ||
    (typeof input.databaseName === "string"
      ? input.databaseName.trim().replace(/^تلاوة\s*:?\s*/u, "")
      : "");
  const looksLikeCode = /^[a-z0-9_.-]+$/i.test(name) && !/[\u0600-\u06FF]/.test(name);
  return name && !looksLikeCode ? `تلاوة ${name}` : "تلاوة مرتلة";
}

export function quranReciterAttribution(reciter: QuranVideoReciter): string {
  return "تلاوة: " + reciter.nameAr;
}

export function quranReciterAuditTrail(reciter: QuranVideoReciter): string {
  return `${reciter.code} (${reciter.nameEn}) — ${reciter.source}`;
}

/**
 * The reciter the Quran pipeline fetches from, as one fact in one place.
 *
 * The audio resolver only accepts a URL that is canonical for the configured per-ayah CDN
 * base, so a Quran row whose content records no audio URL has that CDN's reciter on the
 * recording by construction. That is an invariant, and the credit composer is allowed to
 * rely on it - but only if both sides read the same source of truth. When they were written
 * separately, the composer named Alafasy by hand and the resolver's base came from an
 * environment variable, so widening the resolver would have left the caption naming a man
 * who is not on the recording: the false attribution this catalogue exists to prevent.
 *
 * So the base URL resolves through this function, and both the resolver and the credit
 * composer read the reciter from it. A base that is not in the verified catalogue throws
 * rather than guessing a name, and a test widens the base to prove the credit follows it.
 */
export const QURAN_PIPELINE_AUDIO_BASE_URL_DEFAULT = "https://verses.quran.com/Alafasy/mp3";

export function quranPipelineAudioBaseUrl(): string {
  return process.env.QURAN_AYAH_AUDIO_BASE_URL?.trim() || QURAN_PIPELINE_AUDIO_BASE_URL_DEFAULT;
}

/** The catalogue entry whose base is the pipeline's, or null when the base is not verified. */
export function quranPipelineAudioReciter(): QuranVideoReciter | null {
  const base = quranPipelineAudioBaseUrl().replace(/\/$/, "");
  return QURAN_VIDEO_RECITERS.find((reciter) => reciter.baseUrl.replace(/\/$/, "") === base) ?? null;
}

/**
 * The Arabic name of the reciter on any Quran video whose row does not record which file it
 * fetched. Throws when the configured CDN base is not in the verified catalogue, because a
 * caption that names nobody is a missing credit and a caption that names the wrong man is a
 * false one.
 */
export function quranPipelineReciterNameAr(): string {
  const reciter = quranPipelineAudioReciter();
  if (!reciter) {
    throw new Error(
      "Quran audio base URL is not a verified catalogue reciter: " + quranPipelineAudioBaseUrl() +
      ". Add it to QURAN_VIDEO_RECITERS or point the base at one that is listed.",
    );
  }
  return reciter.nameAr;
}

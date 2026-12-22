import { hadithTextOpensWithChain, stripIsnadFromHadithText } from "./hadith-matn";
import { buildQuranSpanSource, type QuranSpanAyahRow } from "./quran-span-source";
import { parseQuranSpanSourceId, type QuranVerseSpan } from "./quran-verse-span";
import {
  BUNDLED_QURAN_AYAH_RECITER,
  bundledQuranAyahAudioUrl,
  bundledQuranAyahDurationSeconds,
} from "./bundled-quran-ayah-audio";
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import {
  BUNDLED_QURAN_RECITER,
  bundledQuranAudioUrl,
  bundledQuranCardText,
} from "@/features/videos/services/bundled-quran-audio";
import {
  QURAN_AYAH_TIMINGS,
  quranAyahWindowCardText,
} from "@/features/videos/services/quran-ayah-windows";
import { recitationSourceFromAudioUrls } from "./recitation-approval";
import { getServerEnv } from "@/lib/env";
import { PRIMARY_STORY_SOURCES } from "@/features/stories/data/fallback";

export type VideoSourceCategory =
  "quran" | "hadith" | "story" | "dua" | "adhkar";

export type VideoSource = {
  id: string;
  category: VideoSourceCategory;
  title: string;
  text: string;
  sourceLabel: string;
  sourceUrl: string;
  audioUrl?: string | null;
  grade?: string | null;
  additionalSources?: Array<{ label: string; url: string }>;
  audience?: "general" | "kids";
  seriesId?: string;
  seriesTitle?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  episodeTitle?: string;
  ageGroup?: string;
  learningObjective?: string;
  visualTheme?: string;
  generationMode?: string;
  factorySequence?: number;
  /**
   * The passage this source is, when the recording has measured ayah boundaries.
   *
   * A source with a window is a verse (or a run of verses), not the chapter: the film cuts the bundled
   * recording to audioStartMs..audioEndMs, which are the measured boundaries of the first and last ayah
   * in the window. A source without one is the whole chapter, which is what the manual path used to get
   * for every pick.
   */
  window?: { fromAyah: number; toAyah: number };
  audioStartMs?: number;
  audioEndMs?: number;
  surahId?: number;
  ayahNumber?: number;
  cardText?: string;
};

type QuranRow = {
  surah_id: number;
  ayah_number: number;
  text_ar: string;
  text_uthmani: string | null;
};

type HadithRow = {
  id: string;
  hadith_number: string | null;
  text_ar: string;
  grade_ar: string | null;
  ref: string | null;
  published: boolean;
};

type DuaRow = {
  id: string;
  slug: string;
  title_ar: string;
  text_ar: string;
  occasion_ar: string | null;
  source_ar: string | null;
  published: boolean;
};

type StoryRow = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  content: string | null;
  published: boolean;
};

const QURAN_BASE = "https://quran.com";
const HADITH_BASE = "https://sunnah.com";
const SITE_BASE = getServerEnv().NEXT_PUBLIC_SITE_URL;
function clean(value: string | null | undefined) {
  return value?.replace(/\s+/g, " ").trim() ?? "";
}

/**
 * Why a quran source cannot be resolved, in the words the page should show.
 *
 * This used to be one `return null`, so five different causes - a bad number, a verse that is genuinely not
 * stored, an empty text, and a chapter with no bundled recitation - all became the same 404 saying the verse
 * was not in the store. Measured on the composer's own list: 86 of 86 verses were in the store and 82 of them
 * were refused, so the message blamed the one thing that was never wrong. The verse and the audio are
 * different facts and now say so separately.
 */
export type QuranSourceFailure = {
  reason: "invalid" | "missing-verse" | "no-audio" | "no-timings";
  message: string;
};

export function quranSourceFailure(input: {
  surahId: number;
  ayahNumber: number;
  hasRow: boolean;
  text: string | null | undefined;
  /** Whether this chapter recording has measured ayah boundaries. */
  hasTimings?: boolean;
}): QuranSourceFailure | null {
  const { surahId, ayahNumber } = input;
  if (
    !Number.isInteger(surahId) ||
    surahId < 1 ||
    surahId > 114 ||
    !Number.isInteger(ayahNumber) ||
    ayahNumber < 1
  ) {
    return { reason: "invalid", message: "أدخل رقم سورة بين ١ و١١٤ ورقم آية صحيحًا." };
  }
  if (!input.hasRow || !clean(input.text)) {
    return { reason: "missing-verse", message: "الآية غير موجودة في المخزن." };
  }
  if (!bundledQuranAudioUrl(surahId)) {
    return {
      reason: "no-audio",
      message:
        "الآية موجودة في المخزن، لكن هذه السورة بلا تلاوة محفوظة بعد، فلا يمكن تصويرها الآن. " +
        "التلاوة المرخّصة تغطي السور القصيرة فقط حتى تُضاف غيرها.",
    };
  }
  if (input.hasTimings === false) {
    return {
      reason: "no-timings",
      message:
        "تلاوة هذه السورة محفوظة، لكن حدود آياتها غير مقيسة بعد، فالمسار لا يقطع آية منها: " +
        "يصوّرها العامل سورة كاملة. اختر سورة قِيست حدود آياتها، أو اتركها للعامل.",
    };
  }
  return null;
}

/** The resolution with its reason kept, for the page that has to say what went wrong. */
export async function resolveQuranSourceDetail(
  surahId: number,
  ayahNumber: number
): Promise<{ ok: true; source: VideoSource } | { ok: false; failure: QuranSourceFailure }> {
  if (
    !Number.isInteger(surahId) || surahId < 1 || surahId > 114 ||
    !Number.isInteger(ayahNumber) || ayahNumber < 1
  ) {
    return { ok: false, failure: quranSourceFailure({ surahId, ayahNumber, hasRow: false, text: null })! };
  }
  const source = await quranSource(surahId, ayahNumber);
  if (source) return { ok: true, source };
  const rows = await supabaseServerAdminRequest<QuranRow[]>(
    `/rest/v1/quran_ayahs?surah_id=eq.${surahId}&ayah_number=eq.${ayahNumber}&select=surah_id,ayah_number,text_ar,text_uthmani&limit=1`
  );
  const row = rows?.[0];
  const failure = quranSourceFailure({
    surahId,
    ayahNumber,
    hasRow: Boolean(row),
    text: row?.text_uthmani || row?.text_ar || null,
    hasTimings: QURAN_AYAH_TIMINGS.has(surahId),
  });
  return { ok: false, failure: failure ?? { reason: "missing-verse", message: "الآية غير موجودة في المخزن." } };
}

async function quranSource(
  surahId: number,
  ayahNumber: number
): Promise<VideoSource | null> {
  if (
    !Number.isInteger(surahId) ||
    surahId < 1 ||
    surahId > 114 ||
    !Number.isInteger(ayahNumber) ||
    ayahNumber < 1
  ) return null;

  const rows = await supabaseServerAdminRequest<QuranRow[]>(
    `/rest/v1/quran_ayahs?surah_id=eq.${surahId}&ayah_number=eq.${ayahNumber}&select=surah_id,ayah_number,text_ar,text_uthmani&limit=1`
  );
  const row = rows?.[0];
  const text = row?.text_uthmani || row?.text_ar;
  if (!row || !clean(text)) return null;
  // The verse is stored; without a bundled recitation there is still no film to make from it, and the
  // caller now has a reason to say so instead of blaming the verse.
  if (!bundledQuranAudioUrl(surahId)) return null;

  const nameRows = await supabaseServerAdminRequest<Array<{ name_ar: string }>>(
    `/rest/v1/quran_surahs?id=eq.${surahId}&select=name_ar&limit=1`
  );
  const surahName = nameRows?.[0]?.name_ar || `السورة ${surahId}`;

  // The quran category recites a whole short surah from the bundled CC0 set. That recording
  // is chapter-level and no ayah timings exist for it, so a film shows the surah it plays
  // rather than a verse cut out of it. There is no CDN fallback: a surah that is not
  // bundled has no audio, and the caller refuses the request instead of reaching for a
  // source the rights record rejects.
  const bundledAudioUrl = bundledQuranAudioUrl(surahId);
  if (!bundledAudioUrl) return null;

  // A verse is only filmable when we know where it starts and ends in the recording. These are the
  // measured boundaries in QURAN_AYAH_TIMINGS, never an estimate: a chapter with no entry has no window,
  // and the caller refuses with that reason instead of guessing a cut.
  const timings = QURAN_AYAH_TIMINGS.get(surahId);
  const timing = timings?.find((entry) => entry.ayahNumber === ayahNumber);
  if (!timing) return null;

  // The card names the verse the film actually plays, and the text is that verse's own text. This is the
  // change that makes the manual path an ayah film: it used to report `quran:X:1` for every pick, so every
  // manual request became the whole chapter under a narrower label.
  const cardText = quranAyahWindowCardText({
    surahNameAr: surahName,
    fromAyah: ayahNumber,
    toAyah: ayahNumber,
  });
  return {
    id: `quran:${surahId}:${ayahNumber}`,
    category: "quran",
    title: cardText,
    text: clean(text),
    sourceLabel:
      `القرآن الكريم — سورة ${surahName}، الآية ${ayahNumber} — تلاوة ${BUNDLED_QURAN_RECITER.nameAr} ` +
      `(${BUNDLED_QURAN_RECITER.licence})`,
    sourceUrl: `${QURAN_BASE}/${surahId}/${ayahNumber}`,
    audioUrl: bundledAudioUrl,
    window: { fromAyah: ayahNumber, toAyah: ayahNumber },
    audioStartMs: timing.startMs,
    audioEndMs: timing.endMs,
    surahId,
    ayahNumber,
    cardText,
  };
}

/**
 * May a verse be filmed from the per-ayah file the row itself carries, when its chapter has no
 * bundled recording?
 *
 * Until 2026-12-20 the answer was no, and the refusal said the chapter "has no saved recitation".
 * True, and it pointed at the wrong layer: the verse was filmable and the licence covered it - the
 * bundled set is the short surahs, so every long surah was refused as if its verses were missing.
 * The provider's terms allow a direct per-ayah fetch (3.1(c)), the register records the provider
 * and its reciters, and the 29 published films already play from exactly these URLs. So the rule is
 * now: a bundled recording wins where one exists, and where none exists the row's own per-ayah URL
 * is used if and only if it passes the same provider check the published path uses.
 *
 * Pure on purpose: this is the decision, and the decision is what the test can hold. The fetch and
 * the row lookups live in `resolveQuranPerAyahSource` below.
 */
export type PerAyahAudioDecision =
  | { ok: true; sourceId: string; reciterNameAr: string }
  | { ok: false; reason: "no-url" | "bundled-recording-exists" | "not-an-approved-source"; message: string };

/** The reciters the register records, by the path their files live under. */
const RECITER_NAMES_BY_PATH: ReadonlyArray<{ path: string; nameAr: string }> = [
  { path: "/Alafasy/", nameAr: "مشاري راشد العفاسي" },
  { path: "/AbdulBaset/", nameAr: "عبد الباسط عبد الصمد" },
];

export function perAyahAudioDecision(input: {
  surahId: number;
  audioUrl: string | null | undefined;
  hasBundledRecording: boolean;
}): PerAyahAudioDecision {
  const url = typeof input.audioUrl === "string" ? input.audioUrl.trim() : "";
  if (!url) {
    return {
      ok: false,
      reason: "no-url",
      message: `الآية ${input.surahId} بلا تسجيل محفوظ ولا رابط تلاوة على الطلب، فلا شيء يُصوَّر.`,
    };
  }
  if (input.hasBundledRecording) {
    return {
      ok: false,
      reason: "bundled-recording-exists",
      message: "هذه السورة لها تسجيل محفوظ، فالمسار المحفوظ أولى من رابط خارجي.",
    };
  }
  // The same check the published path uses. Not a second list, not a host allowlist beside the
  // register: the register is the only place a source is approved, and this asks it.
  const sourceId = recitationSourceFromAudioUrls([url]);
  if (!sourceId) {
    return {
      ok: false,
      reason: "not-an-approved-source",
      message: `رابط التلاوة ${url} ليس من مصدر مُرخَّص في السجل، فلا يُصوَّر منه.`,
    };
  }
  const reciter = RECITER_NAMES_BY_PATH.find(entry => url.includes(entry.path));
  return {
    ok: true,
    sourceId,
    reciterNameAr: reciter?.nameAr ?? "قارئ من المصدر المرخَّص",
  };
}

/**
 * The source for a single verse filmed from the row's own per-ayah file.
 *
 * No ayah timings are involved and none are needed: the file is the ayah, so there is nothing to
 * cut. That is the whole reason this path exists - the bundled recordings are chapter-level and
 * need measured boundaries, and the long surahs have neither a bundled file nor boundaries.
 */
export async function resolveQuranPerAyahSource(input: {
  surahId: number;
  ayahNumber: number;
  audioUrl: string | null | undefined;
}): Promise<VideoSource | null> {
  const { surahId, ayahNumber } = input;
  if (
    !Number.isInteger(surahId) || surahId < 1 || surahId > 114 ||
    !Number.isInteger(ayahNumber) || ayahNumber < 1
  ) return null;

  const decision = perAyahAudioDecision({
    surahId,
    audioUrl: input.audioUrl,
    hasBundledRecording: Boolean(bundledQuranAudioUrl(surahId)),
  });
  if (!decision.ok) {
    console.warn(`[video-sources] per-ayah audio declined: ${decision.reason} - ${decision.message}`);
    return null;
  }

  const rows = await supabaseServerAdminRequest<QuranRow[]>(
    `/rest/v1/quran_ayahs?surah_id=eq.${surahId}&ayah_number=eq.${ayahNumber}&select=surah_id,ayah_number,text_ar,text_uthmani&limit=1`
  );
  const row = rows?.[0];
  const text = row?.text_uthmani || row?.text_ar;
  if (!row || !clean(text)) return null;

  const nameRows = await supabaseServerAdminRequest<Array<{ name_ar: string }>>(
    `/rest/v1/quran_surahs?id=eq.${surahId}&select=name_ar&limit=1`
  );
  const surahName = nameRows?.[0]?.name_ar || `السورة ${surahId}`;
  const cardText = quranAyahWindowCardText({
    surahNameAr: surahName,
    fromAyah: ayahNumber,
    toAyah: ayahNumber,
  });
  return {
    id: `quran:${surahId}:${ayahNumber}`,
    category: "quran",
    title: cardText,
    text: clean(text),
    sourceLabel:
      `القرآن الكريم — سورة ${surahName}، الآية ${ayahNumber} — تلاوة ${decision.reciterNameAr} ` +
      `(مؤسسة القرآن، Quran Foundation)`,
    sourceUrl: `${QURAN_BASE}/${surahId}/${ayahNumber}`,
    audioUrl: String(input.audioUrl).trim(),
    window: { fromAyah: ayahNumber, toAyah: ayahNumber },
    surahId,
    ayahNumber,
    cardText,
  };
}
/**
 * The source for a quran film whose text is a span of ayahs.
 *
 * The factory films spans by design - a short ayah is joined with the next complete one so the
 * narration clears its floor - but the gate below only matched a single-ayah id, so every span was
 * refused and the refusal blamed the film's text. The id format, the parser and the card all
 * already understood spans; only this resolver did not.
 */
async function quranSpanSource(span: QuranVerseSpan): Promise<VideoSource | null> {
  const [ayahRows, nameRows] = await Promise.all([
    supabaseServerAdminRequest<QuranSpanAyahRow[]>(
      `/rest/v1/quran_ayahs?surah_id=eq.${span.surahId}&ayah_number=gte.${span.fromAyah}&ayah_number=lte.${span.toAyah}` +
        `&select=surah_id,ayah_number,text_ar,text_uthmani&order=ayah_number.asc`
    ),
    supabaseServerAdminRequest<Array<{ name_ar: string }>>(
      `/rest/v1/quran_surahs?id=eq.${span.surahId}&select=name_ar&limit=1`
    ),
  ]);
  const built = buildQuranSpanSource({
    span,
    ayahs: ayahRows ?? [],
    surahNameAr: nameRows?.[0]?.name_ar || `السورة ${span.surahId}`,
    timings: QURAN_AYAH_TIMINGS.get(span.surahId),
    audioUrl: bundledQuranAudioUrl(span.surahId),
    reciterNameAr: BUNDLED_QURAN_RECITER.nameAr,
    reciterLicence: BUNDLED_QURAN_RECITER.licence,
    baseUrl: QURAN_BASE,
  });
  if (!built.ok) {
    console.warn(`[video-sources] quran span refused: ${built.message}`);
    return null;
  }
  return built.source as VideoSource;
}

/**
 * The source for a whole-chapter quran film, which needs no ayah boundary.
 *
 * A window film cuts the recording at two measured numbers, so it cannot be made without them. A
 * whole-chapter film plays the chapter and names no window: the boundary is not a fact it uses. Until
 * this existed, resolveVideoSource answered `quran:62:1` for such a film through the ayah path, which
 * returns null when the chapter has no measured timings - so every chapter outside the fourteen that
 * have them was unfilmable as a quran film for a reason that had nothing to do with whether it can be
 * filmed. The exemption is explicit here rather than a fallback in the caller, so the rule is readable.
 */
export async function resolveQuranChapterSource(surahId: number): Promise<VideoSource | null> {
  if (!Number.isInteger(surahId) || surahId < 1 || surahId > 114) return null;
  const bundledAudioUrl = bundledQuranAudioUrl(surahId);
  if (!bundledAudioUrl) return null;
  const rows = await supabaseServerAdminRequest<QuranRow[]>(
    `/rest/v1/quran_ayahs?surah_id=eq.${surahId}&select=surah_id,ayah_number,text_ar,text_uthmani&order=ayah_number.asc&limit=300`
  );
  const ayahs = (rows ?? [])
    .map((row) => ({ ayahNumber: Number(row.ayah_number) || 0, text: clean(row.text_uthmani || row.text_ar) }))
    .filter((ayah) => ayah.text.length > 0);
  if (!ayahs.length) return null;
  const nameRows = await supabaseServerAdminRequest<Array<{ name_ar: string }>>(
    `/rest/v1/quran_surahs?id=eq.${surahId}&select=name_ar&limit=1`
  );
  const surahName = nameRows?.[0]?.name_ar || `السورة ${surahId}`;
  const cardText = bundledQuranCardText({ surahNameAr: surahName, ayahCount: ayahs.length });
  return {
    id: `quran:${surahId}:1`,
    category: "quran",
    title: cardText,
    text: ayahs.map((ayah) => ayah.text).join(" "),
    sourceLabel:
      `القرآن الكريم — سورة ${surahName} كاملة — تلاوة ${BUNDLED_QURAN_RECITER.nameAr} ` +
      `(${BUNDLED_QURAN_RECITER.licence})`,
    sourceUrl: `${QURAN_BASE}/${surahId}`,
    audioUrl: bundledAudioUrl,
    surahId,
    ayahNumber: 1,
    cardText,
  };
}

async function hadithSource(
  id: string,
  category: "hadith" | "adhkar" = "hadith"
): Promise<VideoSource | null> {
  const rows = await supabaseServerAdminRequest<HadithRow[]>(
    `/rest/v1/hadiths?id=eq.${encodeURIComponent(id)}&published=eq.true&select=id,hadith_number,text_ar,grade_ar,ref,published&limit=1`
  );
  const row = rows?.[0];
  if (!row || !clean(row.text_ar) || !clean(row.grade_ar)) return null;
  if (
    category === "adhkar" &&
    !/(ذِكْر|ذِكْرُ|ذِكْرَ|اذْكُر|سُبْحَانَ|الْحَمْدُ لِلَّه|لَا إِلَهَ إِلَّا اللَّه|أَذْكَار|الاستغفار|الاستغفار)/u.test(
      row.text_ar
    )
  )
    return null;
  if (row.text_ar.length > 360) return null;
  const number = clean(row.hadith_number);
  const reference =
    clean(row.ref) || (number ? `رقم ${number}` : "مرجع الحديث في مكتبة ذِكر");
  return {
    id: row.id,
    category,
    title:
      category === "adhkar"
        ? `ذكر مأثور — ${reference}`
        : `حديث منشور — ${reference}`,
    text: row.text_ar,
    sourceLabel: `الحديث الشريف — ${reference} — الدرجة المسجلة: ${clean(row.grade_ar)}`,
    sourceUrl: HADITH_BASE,
    grade: row.grade_ar,
  };
}

const UUID_SOURCE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function duaSource(id: string): Promise<VideoSource | null> {
  // A curated or editorial dua id is not a uuid; filtering the uuid column with it makes
  // PostgREST reject the whole request (22P02), which failed the render instead of letting
  // the curated registry resolve the source.
  if (!UUID_SOURCE_ID.test(id)) return null;
  const rows = await supabaseServerAdminRequest<DuaRow[]>(
    `/rest/v1/duas?id=eq.${encodeURIComponent(id)}&published=eq.true&select=id,slug,title_ar,text_ar,occasion_ar,source_ar,published&limit=1`
  );
  const row = rows?.[0];
  if (
    !row ||
    !clean(row.text_ar) ||
    row.text_ar.length > 360 ||
    !clean(row.source_ar)
  )
    return null;
  return {
    id: row.id,
    category: "dua",
    title: row.title_ar,
    text: row.text_ar,
    sourceLabel: clean(row.source_ar),
    sourceUrl: `${SITE_BASE}/dua/${encodeURIComponent(row.slug)}`,
  };
}

async function storySource(slug: string): Promise<VideoSource | null> {
  const sources = PRIMARY_STORY_SOURCES[slug] ?? [];
  if (!sources.length) return null;
  let rows: StoryRow[] | null = null;
  try {
    rows = await supabaseServerAdminRequest<StoryRow[]>(
      `/rest/v1/stories?slug=eq.${encodeURIComponent(slug)}&published=eq.true&is_approved=eq.true&user_id=is.null&select=id,slug,title,summary,content,published&limit=1`
    );
  } catch {
    rows = await supabaseServerAdminRequest<StoryRow[]>(
      `/rest/v1/stories?slug=eq.${encodeURIComponent(slug)}&published=eq.true&is_approved=eq.true&user_id=is.null&select=id,slug,title,content,published&limit=1`
    );
  }
  const story = rows?.[0];
  const text = clean(story?.summary || story?.content);
  const primary = sources[0];
  if (!story || !text || text.length > 360 || !primary?.url || !primary.label)
    return null;
  return {
    id: `story:${story.slug}`,
    category: "story",
    title: story.title,
    text,
    sourceLabel: primary.label,
    sourceUrl: primary.url,
    additionalSources: sources
      .slice(1)
      .map(item => ({ label: item.label, url: item.url })),
  };
}

export async function resolveVideoSource(
  category: string,
  sourceId: string
): Promise<VideoSource | null> {
  if (!sourceId) return null;
  if (category === "quran") {
    // The id format carries the span: `quran:94:5` for one ayah, `quran:94:5-6` for two. Matching
    // only the single-ayah form refused every span the factory makes, and said the text was wrong.
    const span = parseQuranSpanSourceId(sourceId);
    if (!span) return null;
    // The chapter path first, unchanged: a chapter with measured boundaries still makes the film it
    // made yesterday. Only when that returns null - no bundled chapter, or no measured window for
    // this ayah - does a shipped per-ayah file answer, and then the window is the file itself.
    if (span.fromAyah === span.toAyah) {
      return (await quranSource(span.surahId, span.fromAyah)) ?? quranAyahFileSource(span.surahId, span.fromAyah);
    }
    return quranSpanSource(span);
  }
  if (category === "hadith" || category === "adhkar") {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sourceId)) {
      return null;
    }
    return hadithSource(sourceId, category);
  }
  if (category === "dua") return duaSource(sourceId);
  if (category === "story" && sourceId.startsWith("story:"))
    return storySource(sourceId.slice("story:".length));
  return null;
}

/**
 * Whether a hadith row carries a matn of its own, or only points at the previous hadith.
 *
 * The picker below asks that a hadith's text be non-empty, at most 360 characters, and graded. It
 * never asked whether the text says anything: a collector's follow-up row - "and he narrated it to
 * us with this chain", "the like of it", "similar to it" - is short, graded, published, and has no
 * matn at all. Its matn is the hadith before it. A card drawn from one of those is an empty card
 * with a chain on it, and on 2026-12-17 that is exactly what request 293dd491 rendered from
 * 23acf44d before P08 refused it: "وَحَدَّثَنَاهُ أَبُو كُرَيْبٍ، حَدَّثَنَا ابْنُ نُمَيْرٍ، حَدَّثَنَا
 * هِشَامٌ، بِهَذَا الإِسْنَادِ."
 *
 * Measured 2026-12-17: 970 of the 12,097 rows that pass the picker's filters are cross-references
 * like this, and 20 of the 53 rows the picker actually offers today (newest 200 published, graded).
 * A rule that offers a chain-only row a third of the time produces empty cards steadily, not once.
 */
export function hadithTextCarriesMatn(textAr: string): boolean {
  const plain = String(textAr ?? "").replace(/[\u064B-\u0652]/gu, "").trim();
  if (!plain) return false;
  return !/(بهذا الإسناد|بهذا الاسناد|بإسناده|باسناده|بمثله|نحوه|وعنه|بنحوه)/u.test(plain);
}

/**

 * Order hadith candidates so a card draws a matn rather than a chain.
 *
 * On 2026-12-17 the picker read the newest 200 published, graded rows: 53 passed its filters and 44
 * of those began with a chain of narration, while 96.6% of the eligible corpus does not begin with a
 * chain at all. The window was the problem, not the text, so the window is wider and the ordering
 * prefers rows that are already a matn.
 *
 * A row that opens with a chain is offered only if its chain can be stripped with confidence. One
 * that cannot is dropped here rather than shipped with a chain on its card - the stripper declines on
 * about six in ten chain-prefixed rows, and a dropped row costs a candidate, not a bad film.
 */
export function preferMatnHadithRows<T extends { text_ar: string }>(
  rows: readonly T[],
): { preferred: T[]; strippable: T[]; dropped: number } {
  const preferred: T[] = [];
  const strippable: T[] = [];
  let dropped = 0;
  for (const row of rows) {
    if (!hadithTextOpensWithChain(row.text_ar)) {
      preferred.push(row);
      continue;
    }
    if (stripIsnadFromHadithText(row.text_ar).stripped) {
      strippable.push(row);
      continue;
    }
    dropped += 1;
  }
  return { preferred, strippable, dropped };
}

const FRESHNESS_READ_LIMIT = 200;
const MATN_READ_LIMIT = 400;
/** The corpus is ~12,000 eligible rows; the offset walks that span in steps of MATN_READ_LIMIT. */
const MATN_CYCLE_ROWS = 12000;
const MATN_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

type HadithRowPage = { rows: HadithRow[]; source: "freshness" | "matn"; offset: number };

const matnRowCache = new Map<string, { at: number; rows: HadithRow[] }>();

function matnOffsetFor(now: Date): number {
  const days = Math.floor(now.getTime() / 86_400_000);
  return (days * MATN_READ_LIMIT) % MATN_CYCLE_ROWS;
}

async function readHadithRows(query: string): Promise<HadithRow[]> {
  try {
    return (await supabaseServerAdminRequest<HadithRow[]>(query)) ?? [];
  } catch (error) {
    // A slow table must cost a source, not the run: on 2026-12-11 this read timed out and the
    // exception travelled up through seeding and killed the video worker for fourteen hours.
    console.warn(`[video-sources] hadith read failed: ${error instanceof Error ? error.message : String(error)}`);
    return [];
  }
}

async function readMatnSlice(now: Date): Promise<{ rows: HadithRow[]; offset: number; cached: boolean }> {
  const offset = matnOffsetFor(now);
  const key = `matn:${offset}`;
  const hit = matnRowCache.get(key);
  if (hit && now.getTime() - hit.at < MATN_CACHE_TTL_MS) return { rows: hit.rows, offset, cached: true };
  const rows = await readHadithRows(
    "/rest/v1/hadiths?published=is.true&grade_ar=not.is.null&select=id,hadith_number,text_ar,grade_ar,ref,published&order=id.asc&limit=" +
      MATN_READ_LIMIT + "&offset=" + offset,
  );
  if (rows.length > 0) matnRowCache.set(key, { at: now.getTime(), rows });
  return { rows, offset, cached: false };
}

/**
 * The hadith picker's candidates, in the order a card should draw them.
 *
 * Two reads, because one window cannot serve both needs. Ordering by `created_at` lands on a
 * chain-heavy import batch - measured 2026-12-17: newest 800 gave 7 chain-free rows out of 237 that
 * passed the filters, oldest 800 gave 3 of 188 - while a random slice of the same eligible corpus is
 * 96.6% chain-free. So freshness is read newest-first, and the matn mass is reached by rotating
 * through the corpus in id order, which is effectively random against the import batches.
 *
 * Both reads are bounded: 200 rows for freshness, 400 for the matn slice. The matn slice is cached
 * in-process for six hours, keyed by offset, so a pick inside the window costs nothing and a miss
 * costs one index read of 400 rows.
 */
export async function listVideoSources(
  category: string
): Promise<VideoSource[]> {
  if (category === "quran") return [];
  if (category === "hadith" || category === "adhkar") {
    const now = new Date();
    // `is.true`, not `eq.true`. The partial index hadiths_source_picker_idx is declared
    // `where published is true and grade_ar is not null`, and the planner will not use it for
    // `published = true`: measured 2026-12-17, the same rows planned as a 9560.55 seq scan plus
    // sort under `= true` and a 0.58 index scan under `is true`. The form of the predicate is
    // the whole difference, so this string must keep the `is` form.
    const [freshRows, matn] = await Promise.all([
      readHadithRows(
        "/rest/v1/hadiths?published=is.true&grade_ar=not.is.null&select=id,hadith_number,text_ar,grade_ar,ref,published&order=created_at.desc&limit=" +
          FRESHNESS_READ_LIMIT,
      ),
      readMatnSlice(now),
    ]);

    const eligibleOf = (rows: HadithRow[]) =>
      rows
        .filter(
          row =>
            clean(row.text_ar).length > 0 &&
            row.text_ar.length <= 360 &&
            clean(row.grade_ar).length > 0 &&
            // A cross-reference to the previous hadith has no matn to draw on a card.
            hadithTextCarriesMatn(row.text_ar)
        )
        .filter(
          row =>
            category !== "adhkar" ||
            /(ذِكْر|ذِكْرُ|ذِكْرَ|اذْكُر|سُبْحَانَ|الْحَمْدُ لِلَّه|لَا إِلَهُ إِلَّا اللَّه|أَذْكَار|الاستغفار)/u.test(
              row.text_ar
            )
        );

    const pages: HadithRowPage[] = [
      { rows: eligibleOf(freshRows), source: "freshness", offset: 0 },
      { rows: eligibleOf(matn.rows), source: "matn", offset: matn.offset },
    ];

    const ordered: HadithRow[] = [];
    const provenance = new Map<string, { source: HadithRowPage["source"]; stripper: boolean }>();
    let dropped = 0;
    for (const page of pages) {
      const { preferred, strippable, dropped: pageDropped } = preferMatnHadithRows(page.rows);
      dropped += pageDropped;
      for (const row of preferred) {
        ordered.push(row);
        provenance.set(row.id, { source: page.source, stripper: false });
      }
      for (const row of strippable) {
        ordered.push(row);
        provenance.set(row.id, { source: page.source, stripper: true });
      }
    }
    console.info(
      "[video-sources] " + category + " picker: freshness read " + pages[0].rows.length +
        " eligible, matn read " + pages[1].rows.length + " eligible at offset " + matn.offset +
        (matn.cached ? " (cached)" : " (read)") + ", " + ordered.length + " clean candidates, " +
        dropped + " chain rows dropped because their isnad could not be stripped.",
    );

    return ordered
      .slice(0, 60)
      .map(row => {
        // Which read supplied the row and whether the card will be shortened: a film that opens on a
        // chain again should say why in the log, not need an afternoon of reading.
        const from = provenance.get(row.id);
        console.info(
          "[video-sources] " + category + " candidate " + row.id + " from " + (from?.source ?? "unknown") +
            " read, stripper " + (from?.stripper ? "will run" : "not needed"),
        );
   const number = clean(row.hadith_number);
        const reference =
          clean(row.ref) ||
          (number ? `رقم ${number}` : "مرجع الحديث في مكتبة ذِكر");
        return {
          id: row.id,
          category: category as "hadith" | "adhkar",
          title:
            category === "adhkar"
              ? `ذكر مأثور — ${reference}`
              : `حديث منشور — ${reference}`,
          text: row.text_ar,
          sourceLabel: `الحديث الشريف — ${reference} — الدرجة المسجلة: ${clean(row.grade_ar)}`,
          sourceUrl: HADITH_BASE,
          grade: row.grade_ar,
        };
        });
  }
  if (category === "dua") {
    const rows = await supabaseServerAdminRequest<DuaRow[]>(
      "/rest/v1/duas?published=eq.true&source_ar=not.is.null&select=id,slug,title_ar,text_ar,occasion_ar,source_ar,published&order=created_at.desc&limit=60"
    );
    return (rows ?? [])
      .filter(
        row =>
          clean(row.text_ar).length > 0 &&
          clean(row.source_ar).length > 0 &&
          row.text_ar.length <= 360
      )
      .map(row => ({
        id: row.id,
        category: "dua" as const,
        title: row.title_ar,
        text: row.text_ar,
        sourceLabel: row.source_ar!,
        sourceUrl: `${SITE_BASE}/dua/${encodeURIComponent(row.slug)}`,
      }));
  }
  if (category === "story") {
    let stories: StoryRow[] | null = null;
    try {
      stories = await supabaseServerAdminRequest<StoryRow[]>(
        "/rest/v1/stories?published=eq.true&is_approved=eq.true&user_id=is.null&select=id,slug,title,summary,content,published&order=created_at.desc&limit=100"
      );
    } catch {
      stories = await supabaseServerAdminRequest<StoryRow[]>(
        "/rest/v1/stories?published=eq.true&is_approved=eq.true&user_id=is.null&select=id,slug,title,content,published&order=created_at.desc&limit=100"
      );
    }
    return stories
      ?.filter(
        story =>
          story.published &&
          (story.summary || story.content) &&
          PRIMARY_STORY_SOURCES[story.slug]?.length
      )
      .map(story => ({
        story,
        sources: PRIMARY_STORY_SOURCES[story.slug],
        primary: PRIMARY_STORY_SOURCES[story.slug][0],
      }))
      .filter(({ primary }) => Boolean(primary.url && primary.label))
      .map(({ story, sources, primary }) => ({
        id: `story:${story.slug}`,
        category: "story" as const,
        title: story.title,
        text: clean(story.summary || story.content),
        sourceLabel: primary.label,
        sourceUrl: primary.url,
        additionalSources: sources
          .slice(1)
          .map(item => ({ label: item.label, url: item.url })),
      }))
      .filter(item => item.text.length > 0 && item.text.length <= 360);
  }
  return [];
}

/**
 * A verse film whose audio is the verse's own file.
 *
 * There is no window to plan and nothing to measure: the file starts at the verse and ends at it, so
 * audioStartMs is 0 and audioEndMs is the file's own duration. That is the whole point of this path -
 * a boundary that cannot be wrong is better than a boundary measured carefully.
 */
async function quranAyahFileSource(
  surahId: number,
  ayahNumber: number
): Promise<VideoSource | null> {
  const audioUrl = bundledQuranAyahAudioUrl(surahId, ayahNumber);
  const durationSeconds = bundledQuranAyahDurationSeconds(surahId, ayahNumber);
  if (!audioUrl || !durationSeconds) return null;

  const rows = await supabaseServerAdminRequest<QuranRow[]>(
    `/rest/v1/quran_ayahs?surah_id=eq.${surahId}&ayah_number=eq.${ayahNumber}&select=surah_id,ayah_number,text_ar,text_uthmani&limit=1`
  );
  const row = rows?.[0];
  const text = row?.text_uthmani || row?.text_ar;
  if (!row || !clean(text)) return null;

  const nameRows = await supabaseServerAdminRequest<Array<{ name_ar: string }>>(
    `/rest/v1/quran_surahs?id=eq.${surahId}&select=name_ar&limit=1`
  );
  const surahName = nameRows?.[0]?.name_ar || `السورة ${surahId}`;
  const cardText = quranAyahWindowCardText({ surahNameAr: surahName, fromAyah: ayahNumber, toAyah: ayahNumber });

  return {
    id: `quran:${surahId}:${ayahNumber}`,
    category: "quran",
    title: cardText,
    text: clean(text),
    sourceLabel:
      `القرآن الكريم — سورة ${surahName}، الآية ${ayahNumber} — تلاوة ${BUNDLED_QURAN_AYAH_RECITER.nameAr} ` +
      `(${BUNDLED_QURAN_AYAH_RECITER.licence})`,
    sourceUrl: `${QURAN_BASE}/${surahId}/${ayahNumber}`,
    audioUrl,
    window: { fromAyah: ayahNumber, toAyah: ayahNumber },
    audioStartMs: 0,
    audioEndMs: Math.round(durationSeconds * 1000),
    surahId,
    ayahNumber,
    cardText,
  } as VideoSource;
}

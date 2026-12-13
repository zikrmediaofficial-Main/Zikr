import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import { quranPipelineAudioBaseUrl } from "@/features/videos/services/quran-reciter";
import { quranVideoReciterLabel } from "@/features/videos/services/quran-reciter";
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
};

type QuranRow = {
  surah_id: number;
  ayah_number: number;
  text_ar: string;
  text_uthmani: string | null;
};

type QuranReciterRow = {
  id: string;
  code: string | null;
  name_ar: string | null;
  base_url_template: string | null;
};

type QuranAudioRow = {
  audio_url: string | null;
  source_url: string | null;
  storage_status: string | null;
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
const QURAN_VIDEO_RECITER_CODE = process.env.QURAN_VIDEO_RECITER_CODE?.trim() || "alafasy";

const QURAN_AYAH_AUDIO_RECITER_CODE = process.env.QURAN_AYAH_AUDIO_RECITER_CODE?.trim() || "alafasy";
// The base and the reciter the credit names come from one place: the verified catalogue.
// See quranPipelineAudioBaseUrl() in features/videos/services/quran-reciter.ts.
const QURAN_AYAH_AUDIO_BASE_URL = quranPipelineAudioBaseUrl();

function clean(value: string | null | undefined) {
  return value?.replace(/\s+/g, " ").trim() ?? "";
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

  const [nameRows, reciterRows] = await Promise.all([
    supabaseServerAdminRequest<Array<{ name_ar: string }>>(
      `/rest/v1/quran_surahs?id=eq.${surahId}&select=name_ar&limit=1`
    ),
    supabaseServerAdminRequest<QuranReciterRow[]>(
      `/rest/v1/quran_reciters?code=eq.${encodeURIComponent(QURAN_VIDEO_RECITER_CODE)}&select=id,code,name_ar,base_url_template&limit=1`
    ),
  ]);
  const surahName = nameRows?.[0]?.name_ar || `السورة ${surahId}`;
  if (QURAN_VIDEO_RECITER_CODE !== QURAN_AYAH_AUDIO_RECITER_CODE) {
    throw new Error(
      "Quran video reciter mismatch: quran_audio catalogue reciter and per-ayah audio CDN reciter must match.",
    );
  }
  const reciter = reciterRows?.[0] ?? null;
  if (!reciter?.id) return null;

  const audioRows = await supabaseServerAdminRequest<QuranAudioRow[]>(
    `/rest/v1/quran_audio?surah_id=eq.${surahId}&reciter_id=eq.${encodeURIComponent(reciter.id)}&select=audio_url,source_url,storage_status&limit=1`
  );
  const audioRow = audioRows?.[0] ?? null;
  const hasCanonicalAudio =
    (typeof audioRow?.audio_url === "string" && /^https?:\/\//i.test(audioRow.audio_url) && !audioRow.audio_url.includes(".supabase.co/storage/v1/object/")) ||
    audioRow?.storage_status === "ready";
  if (!hasCanonicalAudio) return null;

  const exactAyahAudioUrl =
    `${QURAN_AYAH_AUDIO_BASE_URL.replace(/\/$/, "")}/${String(surahId).padStart(3, "0")}${String(ayahNumber).padStart(3, "0")}.mp3`;

  return {
    id: `quran:${surahId}:${ayahNumber}`,
    category: "quran",
    title: `آية من سورة ${surahName}`,
    text,
    sourceLabel: `القرآن الكريم — سورة ${surahName}، الآية ${ayahNumber} — ${quranVideoReciterLabel({ configuredCode: QURAN_VIDEO_RECITER_CODE, databaseName: reciter.name_ar, databaseCode: reciter.code })}`,
    sourceUrl: `${QURAN_BASE}/${surahId}/${ayahNumber}`,
    audioUrl: exactAyahAudioUrl,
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
    const match = sourceId.match(/^quran:(\d+):(\d+)$/);
    return match ? quranSource(Number(match[1]), Number(match[2])) : null;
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

export async function listVideoSources(
  category: string
): Promise<VideoSource[]> {
  if (category === "quran") return [];
  if (category === "hadith" || category === "adhkar") {
    // One source read is one input among several, and the caller already knows how to fall back
    // to the curated list. On 2026-12-11 this read hit a Postgres statement timeout and the
    // exception travelled up through seeding and killed the whole video worker before it
    // processed a single request, for fourteen hours. A slow table must cost a source, not the
    // run, so the failure is named here and the caller carries on.
    let rows: HadithRow[] = [];
    try {
      rows = await supabaseServerAdminRequest<HadithRow[]>(
        "/rest/v1/hadiths?published=eq.true&grade_ar=not.is.null&select=id,hadith_number,text_ar,grade_ar,ref,published&order=created_at.desc&limit=200"
      );
    } catch (error) {
      console.warn(
        `[video-sources] ${category} source read failed, falling back to the curated list: ${error instanceof Error ? error.message : String(error)}`
      );
      return [];
    }
    return (rows ?? [])
      .filter(
        row =>
          clean(row.text_ar).length > 0 &&
          row.text_ar.length <= 360 &&
          clean(row.grade_ar).length > 0
      )
      .filter(
        row =>
          category !== "adhkar" ||
          /(ذِكْر|ذِكْرُ|ذِكْرَ|اذْكُر|سُبْحَانَ|الْحَمْدُ لِلَّه|لَا إِلَهُ إِلَّا اللَّه|أَذْكَار|الاستغفار)/u.test(
            row.text_ar
          )
      )
      .slice(0, 60)
      .map(row => {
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

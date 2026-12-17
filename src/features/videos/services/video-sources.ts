import { hadithTextOpensWithChain, stripIsnadFromHadithText } from "./hadith-matn";
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import {
  BUNDLED_QURAN_RECITER,
  bundledQuranAudioUrl,
  bundledQuranAyahCount,
  bundledQuranCardText,
} from "@/features/videos/services/bundled-quran-audio";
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

  const surahRows = await supabaseServerAdminRequest<QuranRow[]>(
    `/rest/v1/quran_ayahs?surah_id=eq.${surahId}&select=surah_id,ayah_number,text_ar,text_uthmani&order=ayah_number.asc&limit=300`
  );
  const surahTexts = (surahRows ?? [])
    .map((entry) => clean(entry.text_uthmani || entry.text_ar))
    .filter(Boolean);
  const ayahCount = surahTexts.length || bundledQuranAyahCount(surahId) || ayahNumber;

  return {
    id: `quran:${surahId}:1`,
    category: "quran",
    title: `سورة ${surahName}`,
    text: bundledQuranCardText({
      surahNameAr: surahName,
      ayahCount,
    }),
    sourceLabel:
      `القرآن الكريم — سورة ${surahName} كاملة — تلاوة ${BUNDLED_QURAN_RECITER.nameAr} ` +
      `(${BUNDLED_QURAN_RECITER.licence})`,
    sourceUrl: `${QURAN_BASE}/${surahId}`,
    audioUrl: bundledAudioUrl,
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
)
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
        // `is.true`, not `eq.true`. The partial index hadiths_source_picker_idx is declared
        // `where published is true and grade_ar is not null`, and the planner will not use it for
        // `published = true`: measured 2026-12-17, the same rows planned as a 9560.55 seq scan plus
        // sort under `= true` and a 0.58 index scan under `is true`. The form of the predicate is
        // the whole difference, so this string must keep the `is` form.
        "/rest/v1/hadiths?published=is.true&grade_ar=not.is.null&select=id,hadith_number,text_ar,grade_ar,ref,published&order=created_at.desc&limit=800"
      );
    } catch (error) {
      console.warn(
        `[video-sources] ${category} source read failed, falling back to the curated list: ${error instanceof Error ? error.message : String(error)}`
      );
      return [];
    }
    const eligible = (rows ?? [])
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
      )
      ;
    const { preferred, strippable, dropped } = preferMatnHadithRows(eligible);
    if (dropped > 0) {
      console.info(
        "[video-sources] " + category + " picker: " + preferred.length + " matn rows, " +
          strippable.length + " chain rows the stripper can shorten, " + dropped +
          " chain rows dropped because their isnad could not be stripped with confidence.",
      );
    }
    return [...preferred, ...strippable]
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

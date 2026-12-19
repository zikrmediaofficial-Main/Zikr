import "server-only";

import { readPublicJson, readPublicText } from "@/lib/server/public-asset";
import { isSupabaseConfigured, supabaseServerContentRequest } from "@/lib/supabase/server";
import { resolveCanonicalPublished } from "@/lib/data/content-merge";
import { getDatabasePublicationState, getDatabasePublicationStates } from "@/lib/data/publication-visibility";
import { shouldSuppressOfflineFallback } from "@/lib/data/publication-visibility-contract";

import type { Prophet } from "@/features/prophets/types/prophets";
import { prophets as FALLBACK_PROPHETS } from "@/features/prophets/data/fallback";
import { normalizeArabicSearchText } from "@/lib/search/arabic-normalization";

export interface ProphetSection {
  id: string;
  prophetId: string;
  titleAr: string;
  titleEn?: string;
  contentAr: string;
  contentEn?: string;
  sectionType?: string;
  orderNum?: number;
}

export interface ProphetWithStats extends Prophet {
  storyChars: number;
  storySections: number;
}

export interface ProphetDetail extends Prophet {
  sections: ProphetSection[];
}

type ProphetRow = Record<string, unknown>;

/**
 * The columns mapProphetRow reads, and only those.
 *
 * select=* also returns the generated tsvector search columns, which no page renders: one
 * prophet row is 15,202 bytes with select=* and 429 with the six-column projection measured
 * for this change. Supabase's free plan meters egress at 5 GB a month, and this read runs
 * about 5,700 times a day.
 */
const PROPHET_COLUMNS = [
  "id",
  "slug",
  "name_ar",
  "name_en",
  "bio_ar",
  "bio_en",
  "birth_place_ar",
  "birth_place_en",
  "death_place_ar",
  "death_place_en",
  "featured_image_url",
  "thumbnail_url",
  "order_num",
  "metadata",
  "published",
].join(",");

/**
 * The same list without metadata. A list row does not render references or content_status, and
 * metadata is 95% of the payload: the published-prophets list is 317,191 bytes with it and
 * 16,897 without, measured on production. The detail read keeps it because that page renders
 * the references it carries.
 */
const PROPHET_LIST_COLUMNS = [
  "id",
  "slug",
  "name_ar",
  "name_en",
  "bio_ar",
  "bio_en",
  "birth_place_ar",
  "birth_place_en",
  "death_place_ar",
  "death_place_en",
  "featured_image_url",
  "thumbnail_url",
  "order_num",
  "published",
].join(",");

/**
 * The same list for the index page, which renders the name, the thumbnail, three clamped
 * lines of the bio and the story counts — and nothing else. The four place columns are
 * detail-page fields: the index never reads them, so it does not ask for them. The bio stays
 * because the card shows its opening lines.
 */
const PROPHET_INDEX_COLUMNS = [
  "id",
  "slug",
  "name_ar",
  "name_en",
  "bio_ar",
  "bio_en",
  "featured_image_url",
  "thumbnail_url",
  "order_num",
  "published",
].join(",");

// Resolved rows only: a cached promise does not survive a reused isolate.
let offlineProphets: Prophet[] | null = null;
let offlineSections: ProphetSection[] | null = null;

async function loadOfflineJson<T>(fileName: string): Promise<T> {
  return readPublicJson<T>(`offline-content/v1/${fileName}`);
}

async function loadOfflineProphets(): Promise<Prophet[]> {
  if (offlineProphets) return offlineProphets;
  const rows = await loadOfflineJson<ProphetRow[]>("prophets.json");
  offlineProphets = rows
    .filter((row) => row.published === true)
    .map(mapProphetRow)
    .sort(
      (a, b) =>
        (a.orderNum ?? Number.MAX_SAFE_INTEGER) -
        (b.orderNum ?? Number.MAX_SAFE_INTEGER),
    );
  return offlineProphets;
}

async function loadOfflineSections(): Promise<ProphetSection[]> {
  if (offlineSections) return offlineSections;
  const rows = await loadOfflineJson<ProphetRow[]>("prophet_sections.json");
  offlineSections = rows
    .filter((row) => typeof row.content_ar === "string")
    .map(mapSectionRow)
    .sort(
      (a, b) =>
        (a.orderNum ?? Number.MAX_SAFE_INTEGER) -
        (b.orderNum ?? Number.MAX_SAFE_INTEGER),
    );
  return offlineSections;
}

function mapProphetRow(row: ProphetRow): Prophet {
  return {
    id: String(row.id ?? ""),
    nameAr: String(row.name_ar ?? ""),
    nameEn: String(row.name_en ?? ""),
    slug: String(row.slug ?? ""),
    bioAr: typeof row.bio_ar === "string" ? row.bio_ar : undefined,
    bioEn: typeof row.bio_en === "string" ? row.bio_en : undefined,
    birthPlaceAr:
      typeof row.birth_place_ar === "string"
        ? row.birth_place_ar
        : undefined,
    birthPlaceEn:
      typeof row.birth_place_en === "string"
        ? row.birth_place_en
        : undefined,
    deathPlaceAr:
      typeof row.death_place_ar === "string"
        ? row.death_place_ar
        : undefined,
    deathPlaceEn:
      typeof row.death_place_en === "string"
        ? row.death_place_en
        : undefined,
    featuredImageUrl:
      typeof row.featured_image_url === "string"
        ? row.featured_image_url
        : undefined,
    thumbnailUrl:
      typeof row.thumbnail_url === "string"
        ? row.thumbnail_url
        : undefined,
    orderNum:
      typeof row.order_num === "number" ? row.order_num : undefined,
    metadata:
      row.metadata && typeof row.metadata === "object"
        ? (row.metadata as Record<string, unknown>)
        : null,
    published: row.published === true,
  };
}

function mapSectionRow(row: ProphetRow): ProphetSection {
  return {
    id: String(row.id ?? ""),
    prophetId: String(row.prophet_id ?? ""),
    titleAr: String(row.title_ar ?? ""),
    titleEn: typeof row.title_en === "string" ? row.title_en : undefined,
    contentAr: String(row.content_ar ?? ""),
    contentEn: typeof row.content_en === "string" ? row.content_en : undefined,
    sectionType:
      typeof row.section_type === "string" ? row.section_type : undefined,
    orderNum:
      typeof row.order_num === "number" ? row.order_num : undefined,
  };
}

function mapFallbackProphet(
  row: (typeof FALLBACK_PROPHETS)[number],
): Prophet {
  return {
    id: row.id,
    nameAr: row.nameAr,
    nameEn: row.nameEn,
    slug: row.slug,
    bioAr: row.bioAr,
    orderNum: row.order,
    published: true,
    metadata: null,
  };
}

async function getDatabaseProphets(
  columns: string = PROPHET_LIST_COLUMNS,
): Promise<Prophet[] | null> {
  const rows = await supabaseServerContentRequest<ProphetRow[]>(
    `/rest/v1/prophets?select=${columns}&published=eq.true&order=order_num.asc`,
  ).catch((error) => {
    console.error("[prophets] Failed to fetch published prophets:", error);
    return null;
  });

  return rows === null ? null : rows.map(mapProphetRow);
}

export async function getProphets(
  options: { forIndex?: boolean } = {},
): Promise<Prophet[]> {
  let offline: Prophet[] = [];
  try {
    offline = await loadOfflineProphets();
  } catch (error) {
    console.error("[prophets] Offline prophet catalogue unavailable:", error);
  }

  const database = isSupabaseConfigured()
    ? await getDatabaseProphets(options.forIndex ? PROPHET_INDEX_COLUMNS : PROPHET_LIST_COLUMNS)
    : null;
  if (database !== null) {
    if (database.length) return resolveCanonicalPublished(database, offline);
    // A successful empty published query may use only fallback slugs that are
    // not explicitly unpublished in the canonical database.
    const fallback = FALLBACK_PROPHETS.map(mapFallbackProphet);
    const publicationStates = await getDatabasePublicationStates(
      "prophets",
      fallback.map((prophet) => prophet.slug),
    );
    return fallback.filter((prophet) =>
      !shouldSuppressOfflineFallback(publicationStates.get(prophet.slug) ?? "unknown"),
    );
  }

  return offline.length ? offline : FALLBACK_PROPHETS.map(mapFallbackProphet);
}

export async function searchProphets(query: string): Promise<Prophet[]> {
  const normalizedQuery = normalizeArabicSearchText(query).slice(0, 100);
  if (!normalizedQuery) return [];

  if (isSupabaseConfigured()) {
    try {
      const rows = await supabaseServerContentRequest<ProphetRow[]>(
        `/rest/v1/prophets?select=${PROPHET_LIST_COLUMNS}&published=is.true&searchable_normalized=plfts(simple).${encodeURIComponent(normalizedQuery)}&limit=6`,
        { timeoutMs: 5000, retries: 0, cache: "no-store" },
      );
      if (rows.length) return rows.map(mapProphetRow);
    } catch (error) {
      console.error("[prophets] Indexed search failed; using offline fallback:", error);
    }
  }

  return (await getProphets()).filter((prophet) =>
    [prophet.nameAr, prophet.nameEn, prophet.bioAr ?? "", prophet.bioEn ?? "", prophet.birthPlaceAr ?? "", prophet.deathPlaceAr ?? "", prophet.slug]
      .some((value) => normalizeArabicSearchText(value).includes(normalizedQuery)),
  ).slice(0, 6);
}

export async function getProphetBySlug(slug: string): Promise<ProphetDetail | null> {
  const cleanSlug = slug.trim();
  if (!cleanSlug) return null;

  let localProphet: Prophet | undefined;
  let localSections: ProphetSection[] = [];

  try {
    localProphet = (await loadOfflineProphets()).find((item) => item.slug === cleanSlug);
    if (localProphet) {
      localSections = (await loadOfflineSections())
        .filter((section) => section.prophetId === localProphet?.id)
        .sort(
          (a, b) =>
            (a.orderNum ?? Number.MAX_SAFE_INTEGER) -
            (b.orderNum ?? Number.MAX_SAFE_INTEGER),
        );
    }
  } catch (error) {
    console.error("[prophets] Offline prophet detail unavailable:", error);
  }

  const encodedSlug = encodeURIComponent(cleanSlug);
  let databaseLookupFailed = false;
  const dbRows = isSupabaseConfigured()
    ? await supabaseServerContentRequest<ProphetRow[]>(
        `/rest/v1/prophets?select=${PROPHET_COLUMNS}&slug=eq.${encodedSlug}&published=eq.true&limit=1`,
      ).catch((error) => {
        databaseLookupFailed = true;
        console.error("[prophets] Failed to fetch prophet detail:", error);
        return [];
      })
    : [];

  const hasLocalFallback = Boolean(localProphet || FALLBACK_PROPHETS.some((item) => item.slug === cleanSlug));
  if (isSupabaseConfigured() && !dbRows.length && !databaseLookupFailed && hasLocalFallback) {
    const publicationState = await getDatabasePublicationState("prophets", cleanSlug);
    if (shouldSuppressOfflineFallback(publicationState)) return null;
  }

  const dbProphet = dbRows[0] ? mapProphetRow(dbRows[0]) : null;
  if (dbProphet) {
    const dbSections = isSupabaseConfigured()
      ? await supabaseServerContentRequest<ProphetRow[]>(
          `/rest/v1/prophet_sections?prophet_id=eq.${encodeURIComponent(dbProphet.id)}&select=id,prophet_id,title_ar,title_en,content_ar,content_en,section_type,order_num&order=order_num.asc`,
        ).catch((error) => {
          console.error("[prophets] Failed to fetch prophet sections:", error);
          return [];
        })
      : [];

    const sections = dbSections.map(mapSectionRow);
    return {
      ...dbProphet,
      sections: sections.length ? sections : localSections,
    };
  }

  if (localProphet) return { ...localProphet, sections: localSections };

  const fallback = FALLBACK_PROPHETS
    .map(mapFallbackProphet)
    .find((item) => item.slug === cleanSlug);
  return fallback ? { ...fallback, sections: [] } : null;
}
export async function getProphetsWithStats(): Promise<ProphetWithStats[]> {
  // Only the index page calls this, and the index does not render the place columns.
  const prophets = await getProphets({ forIndex: true });
  if (!prophets.length) return [];

  const stats = new Map<string, { chars: number; sections: number }>();

  try {
    const localSections = await loadOfflineSections();
    for (const section of localSections) {
      const current = stats.get(section.prophetId) ?? {
        chars: 0,
        sections: 0,
      };
      current.chars += section.contentAr.length;
      current.sections += 1;
      stats.set(section.prophetId, current);
    }
  } catch (error) {
    console.error("[prophets] Offline prophet stats unavailable:", error);

    const prophetIds = prophets
      .map((prophet) => prophet.id)
      .filter((id) => id.length > 0);

    if (isSupabaseConfigured() && prophetIds.length) {
      const encodedIds = prophetIds.map(encodeURIComponent).join(",");
      const rows = await supabaseServerContentRequest<
        Array<{ prophet_id: string; content_ar: string | null }>
      >(
        `/rest/v1/prophet_sections?select=prophet_id,content_ar&prophet_id=in.(${encodedIds})`,
      ).catch((statsError) => {
        console.error(
          "[prophets] Failed to fetch prophet story stats:",
          statsError,
        );
        return [];
      });

      for (const row of rows) {
        const current = stats.get(row.prophet_id) ?? {
          chars: 0,
          sections: 0,
        };
        current.chars += row.content_ar?.length ?? 0;
        current.sections += 1;
        stats.set(row.prophet_id, current);
      }
    }
  }

  return prophets.map((prophet) => ({
    ...prophet,
    storyChars: stats.get(prophet.id)?.chars ?? 0,
    storySections: stats.get(prophet.id)?.sections ?? 0,
  }));
}

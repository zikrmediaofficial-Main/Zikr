import "server-only";

import { readPublicJson, readPublicText } from "@/lib/server/public-asset";
import { isSupabaseConfigured, supabaseServerContentRequest } from "@/lib/supabase/server";
import { resolveCanonicalPublished } from "@/lib/data/content-merge";
import { getDatabasePublicationState, getDatabasePublicationStates } from "@/lib/data/publication-visibility";
import { shouldSuppressOfflineFallback } from "@/lib/data/publication-visibility-contract";
import { COMPANIONS } from "@/features/companions/data/fallback";
import { uniqueCompanionSummaries } from "@/features/companions/utils/companions";
import { normalizeArabicSearchText } from "@/lib/search/arabic-normalization";

export type CompanionSummary = {
  id: string;
  name_ar: string;
  name_en: string | null;
  title_ar: string | null;
  bio_ar: string | null;
  slug: string;
  category: string | null;
  birth_place_ar?: string | null;
  death_place_ar?: string | null;
  death_year?: string | null;
};

export type CompanionDetail = CompanionSummary & {
  birth_place_ar: string | null;
  death_place_ar: string | null;
  death_year: string | null;
  metadata: Record<string, unknown> | null;
  stories: CompanionStory[];
};

export type CompanionStory = {
  id: string;
  companion_id: string;
  title_ar: string;
  title_en: string | null;
  content_ar: string;
  content_en: string | null;
  story_type: string | null;
  order_num: number | null;
};

// The value is the slug the page is BUILT at, so it must be the canonical slug
// the redirect aliases point to, never the alias itself. The fallback list is
// what generateStaticParams uses when the database read fails, so an alias here
// produces a page that only exists to redirect to a page nobody generated: the
// reader follows a 301 to a 404. Aliases live in scripts/generate-surah-redirects.mjs
// and are redirects only, not pages.
const STATIC_COMPANION_SLUGS: Record<string, string> = {
  "أبو بكر الصديق": "abu-bakr",
  "عمر بن الخطاب": "umar-ibn-khattab",
  "علي بن أبي طالب": "ali-ibn-abi-talib",
  "عثمان بن عفان": "uthman-ibn-affan",
  "خالد بن الوليد": "khalid-ibn-walid",
  "بلال بن رباح": "bilal-ibn-rabah",
  "سلمان الفارسي": "salman-al-farisi",
  "عبد الله بن عباس": "abdullah-ibn-abbas",
  "أبو هريرة": "abu-huraira",
  "سعد بن أبي وقاص": "saad-ibn-abi-waqqas",
};

// The category column speaks six slugs (see
// supabase/migrations/20261217190000_companions_one_category_vocabulary.sql and CATEGORY_LABELS in
// utils/companions.ts). This list used to hold Arabic labels, so the same category had one spelling
// in the table and another in the fallback, and nothing compared them. The values are slugs now, and
// scripts/tests/companions-category-vocabulary.test.ts fails if one of them stops being a known slug
// or stops matching a category the exported catalogue actually uses.
export const STATIC_COMPANION_CATEGORIES: Record<string, string> = {
  "أبو بكر الصديق": "khulafa",
  "عمر بن الخطاب": "khulafa",
  "علي بن أبي طالب": "khulafa",
  "عثمان بن عفان": "khulafa",
  "خالد بن الوليد": "qada",
  "سعد بن أبي وقاص": "qada",
  "بلال بن رباح": "sabiqun",
  "سلمان الفارسي": "sabiqun",
  "عبد الله بن عباس": "ulama",
  "أبو هريرة": "ulama",
};

const FALLBACK_COMPANIONS: CompanionSummary[] = COMPANIONS.map((companion) => ({
  id: "static-" + companion.id,
  name_ar: companion.name_ar,
  name_en: companion.name_en,
  title_ar: companion.title_ar,
  bio_ar: companion.biography_ar,
  slug:
    STATIC_COMPANION_SLUGS[companion.name_ar] ??
    "static-" + companion.id,
  category: STATIC_COMPANION_CATEGORIES[companion.name_ar] ?? null,
}));

// Resolved rows only: a cached promise does not survive a reused isolate.
let offlineCompanions: CompanionSummary[] | null = null;
let offlineStories: CompanionStory[] | null = null;

async function loadOfflineJson<T>(fileName: string): Promise<T> {
  return readPublicJson<T>(`offline-content/v1/${fileName}`);
}

function mapCompanionRow(row: Record<string, unknown>): CompanionSummary {
  return {
    id: String(row.id ?? ""),
    name_ar: String(row.name_ar ?? ""),
    name_en: typeof row.name_en === "string" ? row.name_en : null,
    title_ar: typeof row.title_ar === "string" ? row.title_ar : null,
    bio_ar: typeof row.bio_ar === "string" ? row.bio_ar : null,
    slug: String(row.slug ?? ""),
    category: typeof row.category === "string" ? row.category : null,
    birth_place_ar: typeof row.birth_place_ar === "string" ? row.birth_place_ar : null,
    death_place_ar: typeof row.death_place_ar === "string" ? row.death_place_ar : null,
    death_year: typeof row.death_year === "string" ? row.death_year : null,
  };
}

function mapStoryRow(row: Record<string, unknown>): CompanionStory {
  return {
    id: String(row.id ?? ""),
    companion_id: String(row.companion_id ?? ""),
    title_ar: String(row.title_ar ?? ""),
    title_en: typeof row.title_en === "string" ? row.title_en : null,
    content_ar: String(row.content_ar ?? ""),
    content_en: typeof row.content_en === "string" ? row.content_en : null,
    story_type:
      typeof row.story_type === "string" ? row.story_type : null,
    order_num:
      typeof row.order_num === "number" ? row.order_num : null,
  };
}

async function loadOfflineCompanions(): Promise<CompanionSummary[]> {
  if (offlineCompanions) return offlineCompanions;
  const rows = await loadOfflineJson<Record<string, unknown>[]>("companions.json");
  offlineCompanions = uniqueCompanionSummaries(
    rows
      .filter((row) => row.published === true)
      .map(mapCompanionRow)
      .filter((row) => row.slug && row.name_ar),
  );
  return offlineCompanions;
}

async function loadOfflineStories(): Promise<CompanionStory[]> {
  if (offlineStories) return offlineStories;
  const rows = await loadOfflineJson<Record<string, unknown>[]>("companion_stories.json");
  offlineStories = rows
    .map(mapStoryRow)
    .filter((row) => row.companion_id && row.content_ar)
    .sort(
      (a, b) =>
        (a.order_num ?? Number.MAX_SAFE_INTEGER) -
        (b.order_num ?? Number.MAX_SAFE_INTEGER),
    );
  return offlineStories;
}

function fallbackBySlug(slug: string): CompanionSummary | null {
  return (
    FALLBACK_COMPANIONS.find((companion) => companion.slug === slug) ?? null
  );
}

async function getDatabaseCompanions(): Promise<CompanionSummary[] | null> {
  try {
    const rows = await supabaseServerContentRequest<CompanionSummary[]>(
      "/rest/v1/companions?select=id,name_ar,name_en,title_ar,bio_ar,slug,category,birth_place_ar,death_place_ar,death_year&published=eq.true&order=name_ar.asc",
      { cache: "no-store", timeoutMs: 5000, retries: 0 },
    );
    return Array.isArray(rows)
      ? uniqueCompanionSummaries(rows.filter((row) => row.slug && row.name_ar))
      : null;
  } catch (error) {
    console.error("[companions] Failed to load published content:", error);
    return null;
  }
}

async function filterOfflineCompanionsByPublicationState(
  candidates: CompanionSummary[],
): Promise<CompanionSummary[]> {
  if (!isSupabaseConfigured() || candidates.length === 0) return candidates;

  const publicationStates = await getDatabasePublicationStates(
    "companions",
    candidates.map((candidate) => candidate.slug),
  );

  return candidates.filter((candidate) =>
    !shouldSuppressOfflineFallback(publicationStates.get(candidate.slug) ?? "unknown"),
  );
}

export type CompanionListing = { companions: CompanionSummary[]; unavailable: boolean };

/**
 * The listing, and whether it is empty because nobody wrote anything or because the database did
 * not answer. The page cannot tell those apart from the array alone, and the empty state says
 * "no published biographies yet" - a claim about the content team's work. When the read fails and
 * the bundled fallback is empty too, the page must say the biographies are unavailable rather than
 * put those words in the reader's mouth.
 */
async function loadPublishedCompanions(): Promise<CompanionListing> {
  let offline: CompanionSummary[] = [];
  try {
    offline = await loadOfflineCompanions();
  } catch (error) {
    console.error("[companions] Offline catalogue unavailable:", error);
  }

  const database = isSupabaseConfigured() ? await getDatabaseCompanions() : null;
  const fallback = offline.length ? offline : FALLBACK_COMPANIONS;
  if (database?.length) return { companions: resolveCanonicalPublished(database, fallback), unavailable: false };

  const companions = await filterOfflineCompanionsByPublicationState(fallback);
  // Only a failed read that also left nothing to show is "unavailable". A failed read that the
  // bundled catalogue covers is still a page with biographies on it.
  return { companions, unavailable: database === null && companions.length === 0 };
}

export async function getPublishedCompanions(): Promise<CompanionSummary[]> {
  return (await loadPublishedCompanions()).companions;
}

export async function getPublishedCompanionsState(): Promise<CompanionListing> {
  return loadPublishedCompanions();
}

export async function searchPublishedCompanions(query: string): Promise<CompanionSummary[]> {
  const normalizedQuery = normalizeArabicSearchText(query).slice(0, 100);
  if (!normalizedQuery) return [];

  if (isSupabaseConfigured()) {
    try {
      const rows = await supabaseServerContentRequest<Record<string, unknown>[]>(
        `/rest/v1/companions?select=id,name_ar,name_en,title_ar,bio_ar,slug,category&published=is.true&searchable_normalized=plfts(simple).${encodeURIComponent(normalizedQuery)}&limit=6`,
        { timeoutMs: 5000, retries: 0, cache: "no-store" },
      );
      if (rows.length) return uniqueCompanionSummaries(rows.map(mapCompanionRow).filter((row) => row.slug && row.name_ar));
    } catch (error) {
      console.error("[companions] Indexed search failed; using offline fallback:", error);
    }
  }

  return (await getPublishedCompanions()).filter((item) =>
    [item.name_ar, item.name_en ?? "", item.title_ar ?? "", item.bio_ar ?? "", item.birth_place_ar ?? "", item.death_place_ar ?? "", item.death_year ?? "", item.slug]
      .some((value) => normalizeArabicSearchText(value).includes(normalizedQuery)),
  ).slice(0, 6);
}

export async function getCompanionBySlug(
  slug: string,
): Promise<CompanionDetail | null> {
  const cleanSlug = slug.trim();
  if (!cleanSlug) return null;

  let local: CompanionSummary | null = null;
  let localStories: CompanionStory[] = [];

  try {
    const localCompanions = await loadOfflineCompanions();
    local = localCompanions.find((item) => item.slug === cleanSlug) ?? null;
    if (local) {
      localStories = (await loadOfflineStories()).filter(
        (story) => story.companion_id === local?.id,
      );
    }
  } catch (error) {
    console.error("[companions] Offline detail unavailable:", error);
  }

  if (isSupabaseConfigured()) {
    try {
      const rows = await supabaseServerContentRequest<Record<string, unknown>[]>(
      `/rest/v1/companions?select=id,name_ar,name_en,title_ar,bio_ar,slug,category,birth_place_ar,death_place_ar,death_year,metadata&slug=eq.${encodeURIComponent(cleanSlug)}&published=eq.true&limit=1`,
        { cache: "no-store", timeoutMs: 5000, retries: 0 },
    );

    const row = rows[0];
    if (row) {
      const companion = {
        ...mapCompanionRow(row),
        birth_place_ar:
          typeof row.birth_place_ar === "string" ? row.birth_place_ar : null,
        death_place_ar:
          typeof row.death_place_ar === "string" ? row.death_place_ar : null,
        death_year: row.death_year == null ? null : String(row.death_year),
        metadata:
          row.metadata && typeof row.metadata === "object"
            ? (row.metadata as Record<string, unknown>)
            : null,
      };

      // null means the read did not answer; an empty array means it answered with nothing.
      // Those are different facts and the page must not render them the same way: a failed
      // read falls back to the bundled stories, an empty answer shows the empty state.
      let dbStories: CompanionStory[] | null = null;
      try {
        const storyRows = await supabaseServerContentRequest<Record<string, unknown>[]>(
          `/rest/v1/companion_stories?select=id,companion_id,title_ar,title_en,content_ar,content_en,story_type,order_num&companion_id=eq.${encodeURIComponent(String(row.id))}&order=order_num.asc&limit=100`,
          { cache: "no-store", timeoutMs: 5000, retries: 0 },
        );
        dbStories = storyRows.map(mapStoryRow);
      } catch (error) {
        console.error("[companions] Failed to load companion stories:", error);
      }

      if (dbStories === null) {
        console.warn(
          `[companions] story read failed for ${cleanSlug}: serving ${localStories.length} bundled stor${localStories.length === 1 ? "y" : "ies"}`,
        );
      } else if (dbStories.length === 0 && localStories.length > 0) {
        console.warn(
          `[companions] the database answered with no stories for ${cleanSlug} while ${localStories.length} bundled ones exist; serving the database answer`,
        );
      }

      return {
        ...companion,
        stories: dbStories ?? localStories,
      };
      }
    } catch (error) {
      console.error("[companions] Failed to load companion detail:", error);
    }
  }

  const hasLocalFallback = Boolean(local || fallbackBySlug(cleanSlug));
  if (isSupabaseConfigured() && hasLocalFallback) {
    const publicationState = await getDatabasePublicationState("companions", cleanSlug);
    if (shouldSuppressOfflineFallback(publicationState)) return null;
  }

  if (local) {
    return {
      ...local,
      birth_place_ar: null,
      death_place_ar: null,
      death_year: null,
      metadata: null,
      // The row read itself did not answer, so the bundled stories are the only ones there
      // are. Suppressing them here is what emptied every companion page while the gateway
      // answered 402: the fallback fired only when the database was not configured, never
      // when it was configured and unreachable.
      stories: localStories,
    };
  }

  const fallback = fallbackBySlug(cleanSlug);
  return fallback
    ? {
        ...fallback,
        birth_place_ar: null,
        death_place_ar: null,
        death_year: null,
        metadata: null,
        stories: [],
      }
    : null;
}

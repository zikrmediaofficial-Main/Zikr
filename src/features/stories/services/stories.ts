import "server-only";

import { supabaseServerAnonRequest, supabaseServerContentRequest } from "@/lib/supabase/server";
import { ServiceError } from "@/lib/types/common";
import type { Story, StoryCategory } from "@/features/stories/types/stories";
import { PRIMARY_STORY_SOURCES, FALLBACK_STORIES } from "@/features/stories/data/fallback";
import { normalizeArabicSearchText } from "@/lib/search/arabic-normalization";

interface StoryRow {
  id: string;
  slug: string;
  title: string;
  summary?: string;
  content?: string;
  category: string;
  mood?: string;
  published?: boolean;
  is_approved?: boolean;
  user_id?: string | null;
  metadata?: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
}

function mapStoryRow(row: StoryRow): Story {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    content: row.content,
    category: row.category as StoryCategory,
    metadata: row.metadata,
    primarySources: PRIMARY_STORY_SOURCES[row.slug],
    published: row.published,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function isStoryRow(item: unknown): item is StoryRow {
  if (!item || typeof item !== "object") return false;
  const row = item as Partial<StoryRow>;
  return Boolean(row.id && row.slug && row.title && row.category);
}

function hasSupabaseConfig() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

const CACHE_TTL = 60_000;

export function invalidateStoriesCache(): void {
  cachedStories.clear();
}
const cachedStories = new Map<number, { data: Story[]; timestamp: number }>();

export async function getStories(limit = 100): Promise<Story[]> {
  const safeLimit = Math.max(1, Math.min(1000, Math.floor(limit) || 1));
  const cached = cachedStories.get(safeLimit);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return cached.data;
  }

  const fallback = () => {
    const data = FALLBACK_STORIES.slice(0, safeLimit);
    cachedStories.set(safeLimit, { data, timestamp: Date.now() });
    return data;
  };

  try {
    if (!hasSupabaseConfig()) return fallback();

    let response: StoryRow[] | undefined;
    try {
      response = await supabaseServerContentRequest<StoryRow[]>(
        `/rest/v1/stories?select=id,slug,title,summary,content,category,mood,metadata,published,created_at,updated_at&published=eq.true&is_approved=eq.true&user_id=is.null&limit=${safeLimit}&order=created_at.desc`,
        { cache: "force-cache", next: { revalidate: 60, tags: ["public-stories"] } }
      );
    } catch (summaryError) {
      console.warn("[stories] Summary column may not exist, trying without it", summaryError);
      response = await supabaseServerContentRequest<StoryRow[]>(
        `/rest/v1/stories?select=id,slug,title,category,published,created_at,updated_at&published=eq.true&is_approved=eq.true&user_id=is.null&limit=${safeLimit}&order=created_at.desc`,
        { cache: "force-cache", next: { revalidate: 60, tags: ["public-stories"] } }
      );
    }

    if (!Array.isArray(response)) {
      console.warn("[stories] Invalid response type from Supabase, got:", typeof response);
      return fallback();
    }

    if (response.length === 0) {
      console.info("[stories] Supabase returned no published stories; using curated fallback");
      return fallback();
    }

    if (!response.every(isStoryRow)) {
      console.error("[stories] Response validation failed; using curated fallback");
      return fallback();
    }

    const mapped = response.map(mapStoryRow);
    cachedStories.set(safeLimit, { data: mapped, timestamp: Date.now() });
    return mapped;
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    console.error("[stories] Failed to fetch from Supabase:", errorMsg);

    if (error instanceof ServiceError) {
      console.error(
        "[stories] Service error code:",
        error.code,
        "Status:",
        error.statusCode
      );
    }

    return fallback();
  }
}

export async function searchStories(query: string): Promise<Story[]> {
  const normalizedQuery = normalizeArabicSearchText(query).slice(0, 100);
  if (!normalizedQuery) return [];

  if (hasSupabaseConfig()) {
    try {
      const rows = await supabaseServerAnonRequest<StoryRow[]>(
        `/rest/v1/stories?select=id,slug,title,summary,content,category,mood,metadata,published,created_at,updated_at&published=is.true&is_approved=eq.true&user_id=is.null&searchable_normalized=plfts(simple).${encodeURIComponent(normalizedQuery)}&order=created_at.desc&limit=6`,
        { timeoutMs: 3500, retries: 0, cache: "no-store" },
      );
      if (rows.length) return rows.filter(isStoryRow).map(mapStoryRow);
    } catch (error) {
      console.error("[stories] Indexed search failed; using cached fallback:", error);
    }
  }

  return (await getStories()).filter((story) =>
    [story.title, story.summary ?? "", story.content ?? "", story.category, story.slug]
      .some((value) => normalizeArabicSearchText(value).includes(normalizedQuery)),
  ).slice(0, 6);
}

export async function getStoryBySlug(slug: string): Promise<Story | null> {
  const stories = await getStories(1000);
  const story = stories.find((s) => s.slug === slug);
  return story || null;
}

export async function getStoriesByCategory(
  category: StoryCategory
): Promise<Story[]> {
  const stories = await getStories();
  return stories.filter((s) => s.category === category);
}

export async function getStoriesByIds(ids: string[]): Promise<Story[]> {
  if (!ids || ids.length === 0) return [];
  const stories = await getStories();
  return stories.filter((s) => ids.includes(s.id));
}


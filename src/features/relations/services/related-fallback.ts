/**
 * The related block for an article the relation table never linked.
 *
 * `content_relations` is rebuilt in batches and only records pairs that share a topic, so an
 * article that matches nothing has no edge at all and its block renders empty. This reads the
 * published corpus and hands it to the ranker, which keeps only candidates that share a tag
 * or a topic with the seed.
 *
 * Cost: one admin read of article metadata (slug, titles, tags, category) for the published
 * corpus, on the pages that would otherwise render nothing. No bodies are read.
 */
import { topicsForArticle } from "@/lib/content-topics";
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import type { RelatedContentLink } from "@/features/relations/services/related-content";
import {
  rankFallbackArticles,
  type FallbackArticleCandidate,
  type FallbackArticleSeed,
} from "@/features/relations/services/related-fallback-rank";

type ArticleRow = {
  slug?: string;
  title_ar?: string;
  title_en?: string;
  tags?: string[] | null;
  category_id?: string | null;
};

/** The corpus is 175 published articles; the cap keeps the read bounded as it grows. */
const CANDIDATE_POOL = 400;

export async function getFallbackRelatedArticles(
  slug: string,
  options: { limit?: number } = {},
): Promise<RelatedContentLink[]> {
  const limit = Math.max(1, Math.min(12, options.limit ?? 6));
  const cleanSlug = slug?.trim();
  if (!cleanSlug) return [];

  let rows: ArticleRow[] = [];
  try {
    rows =
      (await supabaseServerAdminRequest<ArticleRow[]>(
        `/rest/v1/articles?select=slug,title_ar,title_en,tags,category_id&published=eq.true&order=created_at.desc&limit=${CANDIDATE_POOL}`,
      )) ?? [];
  } catch (error) {
    // Loud and named, for the same reason as the main lookup: a page that quietly lost its rail is
    // how the rail stops being trusted, and this line is what says which page to re-run.
    console.error(
      `[relations] DEGRADED article/${cleanSlug}: the fallback candidate lookup failed, so the page renders without its rail`,
      error,
    );
    return [];
  }

  const seedRow = rows.find((row) => row.slug === cleanSlug);
  if (!seedRow) return [];

  const seedTags = Array.isArray(seedRow.tags) ? seedRow.tags : [];
  const seed: FallbackArticleSeed = {
    slug: cleanSlug,
    tags: seedTags,
    categoryId: seedRow.category_id ?? null,
    topics: topicsForArticle({ tags: seedTags, titleAr: seedRow.title_ar ?? "" }),
  };

  const candidates: FallbackArticleCandidate[] = rows
    .filter((row): row is ArticleRow & { slug: string } => typeof row.slug === "string" && row.slug.length > 0)
    .map((row) => ({
      slug: row.slug,
      titleAr: row.title_ar ?? "",
      titleEn: row.title_en ?? "",
      tags: Array.isArray(row.tags) ? row.tags : [],
      categoryId: row.category_id ?? null,
    }));

  return rankFallbackArticles(seed, candidates, limit).map((candidate) => ({
    type: "article" as const,
    slug: candidate.slug,
    titleAr: candidate.titleAr,
    titleEn: candidate.titleEn,
    relationKind: "topic" as const,
  }));
}

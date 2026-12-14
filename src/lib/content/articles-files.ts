import "server-only";

import { readPublicJson } from "@/lib/server/public-asset";

/**
 * Phase 1: articles are read from files in the repository, not from the
 * database. Runtime data (views, counters) stays in the database and is merged
 * at the call site.
 */
export type ArticleFile = {
  id: string;
  slug: string;
  title_ar: string;
  title_en: string | null;
  summary_ar: string | null;
  summary_en: string | null;
  content_ar: string | null;
  content_en: string | null;
  author: string | null;
  category_id: string | null;
  tags: string[] | null;
  featured_image_url: string | null;
  metadata: Record<string, unknown> | null;
  published: boolean | null;
  created_at: string | null;
  /**
   * Set when the English body does not exist yet: either the field holds Arabic, or it holds a
   * one-line placeholder. The English index skips these and the English article page says so
   * plainly rather than showing a fragment or a 404. scripts/tests/article-english-body.test.ts
   * fails when a file should carry this and does not.
   */
  translation_status?: string | null;
};

// Generated from content/articles/*.json by scripts/build-content-bundles.mjs.
// The Worker cannot walk the repository at request time, so the files are
// bundled into one asset at build time.
const ARTICLES_BUNDLE = "content-bundles/article-files.json";

let cache: ArticleFile[] | null = null;

export async function readArticleFiles(): Promise<ArticleFile[]> {
  if (cache) return cache;
  const rows = await readPublicJson<ArticleFile[]>(ARTICLES_BUNDLE);
  rows.sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  cache = rows;
  return rows;
}

export async function findArticleFileBySlug(slug: string): Promise<ArticleFile | null> {
  const rows = await readArticleFiles();
  return rows.find((row) => row.slug === slug) ?? null;
}

export async function listArticleSlugs(): Promise<string[]> {
  const rows = await readArticleFiles();
  return rows.filter((row) => row.published === true).map((row) => row.slug);
}

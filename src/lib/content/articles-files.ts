import "server-only";

import { readPublicJson } from "@/lib/server/public-asset";
import { mergeArticleSources } from "@/lib/content/article-source-merge";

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

// The rows exported from the database by scripts/bake-article-catalogue.mjs, for the published
// articles the repository has no file for. Generated, and absent from a build with no database
// configuration - the merge then serves the files alone.
const ARTICLE_ROWS_BUNDLE = "content-bundles/article-rows.json";

let cache: ArticleFile[] | null = null;

async function readArticleRows(): Promise<ArticleFile[]> {
  try {
    const bundle = await readPublicJson<{ articles?: ArticleFile[] }>(ARTICLE_ROWS_BUNDLE);
    return Array.isArray(bundle.articles) ? bundle.articles : [];
  } catch {
    // No rows bundle: a build with no database configuration. The files are the catalogue then,
    // and scripts/bake-article-catalogue.mjs has already said so in the build log.
    return [];
  }
}

export async function readArticleFiles(): Promise<ArticleFile[]> {
  if (cache) return cache;
  const [files, rows] = await Promise.all([
    readPublicJson<ArticleFile[]>(ARTICLES_BUNDLE),
    readArticleRows(),
  ]);
  const { merged, fileOnly } = mergeArticleSources(files, rows);
  if (fileOnly.length > 0) {
    // A repository article the rows do not cover is served from the repository, and named here so
    // it is never a silent disappearance in the other direction.
    console.warn(
      `[articles] ${fileOnly.length} repository article(s) are not rows in the database and are served from the repository: ${fileOnly.slice(0, 10).join(", ")}${fileOnly.length > 10 ? " and more" : ""}`,
    );
  }
  merged.sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  cache = merged;
  return merged;
}

export async function findArticleFileBySlug(slug: string): Promise<ArticleFile | null> {
  const rows = await readArticleFiles();
  return rows.find((row) => row.slug === slug) ?? null;
}

export async function listArticleSlugs(): Promise<string[]> {
  const rows = await readArticleFiles();
  return rows.filter((row) => row.published === true).map((row) => row.slug);
}

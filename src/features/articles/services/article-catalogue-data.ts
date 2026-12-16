import catalogueData from "../../../../content/article-catalogue.json";
import {
  applyCatalogueEntry,
  type ArticleCatalogue,
  type PublishedState,
} from "@/features/articles/services/article-catalogue";
import type { Article } from "@/features/articles/types/articles";

/**
 * The catalogue this build was made with, generated from the database by
 * scripts/bake-article-catalogue.mjs.
 *
 * `publishedState` is "database" only when the build was told the row decides. Until then the
 * row's published state is still in the file, still counted and still compared by the build; it
 * simply does not take effect.
 */
const catalogue = ((catalogueData as { articles?: ArticleCatalogue }).articles ?? {}) as ArticleCatalogue;
const publishedState: PublishedState =
  (catalogueData as { publishedState?: PublishedState }).publishedState === "database" ? "database" : "file";
const holds = new Set(
  ((catalogueData as { holds?: { slug: string }[] }).holds ?? []).map((hold) => hold.slug),
);

export const cataloguePublishedState = publishedState;

export function applyCatalogueToArticle(article: Article): Article {
  return applyCatalogueEntry(article, catalogue, { publishedState, holds });
}

export function applyCatalogue(articles: Article[]): Article[] {
  return articles.map(applyCatalogueToArticle);
}

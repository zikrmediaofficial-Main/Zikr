/**
 * How many of the articles a page actually renders sit on each shelf.
 *
 * The chip count and the list below it have to agree, and the identifier that says which
 * shelf an article is on depends on where the article came from: the static catalogue stores
 * a category slug, the database stores a category id. Matching only the id made every chip
 * read (0) while the list below held 151 articles, and the page could not tell the reader
 * that its own numbers were wrong.
 *
 * One predicate answers both questions, so a count can never disagree with the set it
 * describes, whichever content source is configured.
 */
export type ShelfLike = { id: string; slug: string };
export type ShelfCoded = { categoryId?: string | null };

export function isOnShelf(article: ShelfCoded, shelf: ShelfLike): boolean {
  const value = article.categoryId;
  if (!value) return false;
  return value === shelf.id || value === shelf.slug;
}

/**
 * The articles on one shelf, in catalogue order.
 *
 * A shelf page renders this array and a chip shows its length, so the number beside a shelf and
 * the list behind it are the same value rather than two counts that agree today.
 */
export function articlesOnShelf<T extends ShelfCoded>(
  articles: readonly T[],
  shelf: ShelfLike,
): T[] {
  return articles.filter((article) => isOnShelf(article, shelf));
}

export function countArticlesPerShelf<T extends ShelfCoded>(
  articles: readonly T[],
  shelves: readonly ShelfLike[],
): Map<string, number> {
  return new Map(shelves.map((shelf) => [shelf.id, articlesOnShelf(articles, shelf).length]));
}

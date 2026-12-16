/**
 * The database's shelf, and - when the build says so - its published state, applied over whatever
 * the source shipped with.
 *
 * Kept free of any data import so the rules can be tested on their own: the catalogue itself is
 * generated from production by scripts/bake-article-catalogue.mjs and loaded by
 * article-catalogue-data.ts.
 */

export type CatalogueEntry = { shelf: string | null; published: boolean };
export type ArticleCatalogue = Record<string, CatalogueEntry>;

/**
 * `database` means the row decides whether an article is published; `file` means the row's answer
 * is recorded and compared but the file still decides. The value comes from the generated
 * catalogue, so the flip is a value a deploy sets, not a side effect of deploying.
 */
export type PublishedState = "file" | "database";

export type CatalogueSubject = { slug: string; categoryId?: string; published: boolean };

/**
 * The entry for a slug, or undefined when this build's catalogue has never heard of it.
 *
 * A null shelf in the catalogue is a real answer: the database leaves that article unshelved, and
 * it must stay unshelved rather than inherit the catalogue's older value. Only a slug the
 * catalogue does not know keeps what the source shipped with, so an article added between builds
 * is not silently moved to no shelf or to a shelf nobody chose.
 */
export function catalogueEntryFor(
  catalogue: ArticleCatalogue,
  slug: string | undefined,
): CatalogueEntry | undefined {
  if (!slug || !Object.prototype.hasOwnProperty.call(catalogue, slug)) return undefined;
  return catalogue[slug];
}

export function applyCatalogueEntry<T extends CatalogueSubject>(
  article: T,
  catalogue: ArticleCatalogue,
  options: { publishedState: PublishedState; holds?: ReadonlySet<string> },
): T {
  const entry = catalogueEntryFor(catalogue, article.slug);
  if (!entry) return article;

  const shelf = entry.shelf ?? undefined;
  const held = options.holds?.has(article.slug) ?? false;
  // A hold is a named decision with a reason in the artefact, and it only ever withholds: it can
  // keep an article off the site when the row publishes it, never put one on. It applies whichever
  // source would otherwise decide, because a row exported into the bundle has no file to hold it.
  const published = held
    ? false
    : options.publishedState === "database"
      ? entry.published
      : article.published;

  if (shelf === article.categoryId && published === article.published) return article;
  return { ...article, categoryId: shelf, published };
}

/**
 * One article list out of two sources: the repository's files and the rows exported from the
 * database at build.
 *
 * The rows win on a slug both carry, because the database is where an article is edited. A file
 * whose slug no row carries is kept and named in `fileOnly`, so a repository article cannot vanish
 * because the database happened not to cover it - the caller decides whether to serve it or drop
 * it, and either way the build says so.
 */
export type ArticleSourceRow = { slug: string };

export function mergeArticleSources<T extends ArticleSourceRow>(
  fileRows: T[],
  rowRows: T[],
): { merged: T[]; fileOnly: string[]; overridden: string[] } {
  const bySlug = new Map<string, T>();
  const overridden: string[] = [];
  for (const row of rowRows) {
    if (!row?.slug) continue;
    bySlug.set(row.slug, row);
  }
  for (const file of fileRows) {
    if (!file?.slug) continue;
    if (bySlug.has(file.slug)) {
      overridden.push(file.slug);
      continue;
    }
    bySlug.set(file.slug, file);
  }
  const rowSlugs = new Set(rowRows.map((row) => row?.slug).filter(Boolean));
  const fileOnly = fileRows.map((file) => file?.slug).filter((slug) => slug && !rowSlugs.has(slug));
  return { merged: [...bySlug.values()], fileOnly, overridden };
}

/**
 * The content bundles the app reads, built from the files under content/.
 *
 * Declared here because the builder is a .mjs and this repository compiles with allowJs off: a
 * test that imports it needs the shape written down, and the shape is small.
 */
export type ContentBundles = {
  "article-files.json": Array<Record<string, unknown>>;
  "competitions.json": Array<Record<string, unknown>>;
  "seerah-narratives.json": Array<Record<string, unknown>>;
};

export function buildContentBundles(): Promise<ContentBundles>;

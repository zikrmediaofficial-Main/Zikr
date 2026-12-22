/**
 * Every published content type the sitemap builder emits, and the check that none of them silently
 * produces zero URLs.
 *
 * Why this exists. On 22 December 2026 /sitemap-content/0.xml carried zero /videos/ URLs while 120
 * films were published. Nothing failed: the builder had simply never emitted that type, and a
 * sitemap that is missing a whole type looks exactly like a sitemap for a site that does not have
 * it. The same shape sits one layer down - every fetch in the builder catches its error and returns
 * an empty array, so a failed read renders as "there are no battles" and the type disappears without
 * a word.
 *
 * So the types are declared here, next to each other, and the bake refuses to write a sitemap in
 * which a declared type produced nothing. A type that is genuinely not indexable does not belong in
 * this list: /videos/<slug> declares `noindex: true` in its own page, and the test that guards this
 * file reads that rule from the page rather than trusting this comment.
 */

export type SitemapContentType = {
  /** The name the log and the failure message use. */
  type: string;
  /** Every URL of this type starts with this path segment. */
  urlPrefix: string;
};

export const SITEMAP_CONTENT_TYPES: readonly SitemapContentType[] = [
  { type: "scholars", urlPrefix: "/scholars/" },
  { type: "hadith books", urlPrefix: "/hadith/" },
  { type: "stories", urlPrefix: "/stories/" },
  { type: "library articles", urlPrefix: "/library/" },
  { type: "prophets", urlPrefix: "/prophets/" },
  { type: "duas", urlPrefix: "/dua/" },
  { type: "battles", urlPrefix: "/battles/" },
  { type: "companions", urlPrefix: "/companions/" },
  { type: "kids stories", urlPrefix: "/kids/" },
] as const;

/**
 * Which declared types produced no URL at all.
 *
 * Pure, so the test can prove it fails on the case it exists for rather than only passing on the
 * day it ran. `urls` is any list of absolute URLs.
 */
export function contentTypesWithoutUrls(
  urls: readonly string[],
  types: readonly SitemapContentType[] = SITEMAP_CONTENT_TYPES,
): SitemapContentType[] {
  return types.filter((entry) => !urls.some((url) => url.includes(entry.urlPrefix)));
}

/**
 * Which detail routes are indexable according to their own page, keyed by URL prefix.
 *
 * The rule lives in the page: `noindex: true`, `robots: { index: false }`, or nothing. This reads
 * the page source because the alternative - a second list of route names - is the thing that
 * drifts, and the drift is invisible: a type flips to indexable and the sitemap keeps omitting it.
 */
export function pageDeclaresNoindex(source: string): boolean {
  return /noindex\s*:\s*true/.test(source) || /robots\s*:\s*\{[^}]*index\s*:\s*false/.test(source);
}

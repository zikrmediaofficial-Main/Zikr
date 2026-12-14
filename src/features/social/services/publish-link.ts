/**
 * Public page link appended to a published post. The queue body already carries
 * the canonical link for most items, so appending unconditionally printed the
 * same link twice, on two separate lines, in the published YouTube description.
 */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function captionCarriesUrl(body: string, url: string): boolean {
  if (!body || !url) return false;
  // A URL only counts when it ends where the path ends: /quran/2/7 must not match
  // inside /quran/2/70.
  return new RegExp(`${escapeRegExp(url)}(?![\\w-])`).test(body);
}

/** Body plus the public link, with the link printed once. Wording is untouched. */
export function withPublicUrl(body: string | null | undefined, url: string): string {
  const text = (body ?? "").trim();
  if (!text) return url;
  if (!url) return text;
  return captionCarriesUrl(text, url) ? text : `${text}\n\n${url}`;
}

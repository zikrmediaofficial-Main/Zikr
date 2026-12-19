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
  if (new RegExp(`${escapeRegExp(url)}(?![\\w-])`).test(body)) return true;
  // A body that already points at the site's own root counts too. Noah's published
  // description carried "الموقع: https://<host>" and the publisher appended
  // "https://<host>/videos" beneath it, so the film that went out on 19 December had two
  // link lines. The root is a link to the site; adding a deeper path to a body that
  // already carries one is the duplicate, whatever the path is. A body carrying a
  // different page on the same host is unaffected: it holds no bare origin, so the
  // exact-path rule above still decides it.
  let origin: string | null = null;
  try {
    origin = new URL(url).origin;
  } catch {
    origin = null;
  }
  if (!origin) return false;
  return new RegExp(`${escapeRegExp(origin)}(?![\\w./-])`).test(body);
}

/** Body plus the public link, with the link printed once. Wording is untouched. */
export function withPublicUrl(body: string | null | undefined, url: string): string {
  const text = (body ?? "").trim();
  if (!text) return url;
  if (!url) return text;
  return captionCarriesUrl(text, url) ? text : `${text}\n\n${url}`;
}

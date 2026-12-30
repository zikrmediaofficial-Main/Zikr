export const MAX_MEDIA_IMAGE_BYTES = 3 * 1024 * 1024;

/**
 * How many rows the admin media list reads in one go.
 *
 * It is exported because the number is load-bearing in two places, not one: the query that reads
 * the list, and the page's claim about what the list it is looking at contains. A list shorter than
 * this is the whole table; a list that fills it is only the newest slice.
 */
export const ADMIN_MEDIA_LIST_LIMIT = 300;

export const MEDIA_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;

export const MEDIA_IMAGE_ACCEPT = MEDIA_IMAGE_MIME_TYPES.join(",");

export function isAllowedMediaImageType(value: string): boolean {
  return (MEDIA_IMAGE_MIME_TYPES as readonly string[]).includes(value);
}

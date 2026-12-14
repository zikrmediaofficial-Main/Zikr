/**
 * Sunnah.com does not expose a bulk /v1/hadiths route on the live API: hadiths
 * are served per collection and book, one page at a time, with `total` and
 * `next` in the payload. The ingestion cursor therefore walks
 * collection -> book -> page and keeps its position in the source row
 * (fetch_url carries the collection and book, pagination_page carries the page).
 */

export type SunnahTarget = { collection: string; book: string; page: number };

const COLLECTION_SEGMENT = "[a-z0-9][a-z0-9-]{0,39}";
const BOOK_SEGMENT = "[0-9]{1,6}";
const HADITHS_PATH = new RegExp(
  `^/v1/collections/(${COLLECTION_SEGMENT})/books/(${BOOK_SEGMENT})/hadiths$`,
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Returns null for any URL that is not a Sunnah.com per-book hadiths endpoint. */
export function parseSunnahHadithsUrl(value: string | null | undefined): SunnahTarget | null {
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== "api.sunnah.com") return null;
  const match = HADITHS_PATH.exec(url.pathname);
  if (!match) return null;
  const page = Number(url.searchParams.get("page") ?? "1");
  return {
    collection: match[1],
    book: match[2],
    page: Number.isSafeInteger(page) && page >= 1 ? page : 1,
  };
}

export function sunnahHadithsUrl(target: SunnahTarget, limit = 100): string {
  const page = Math.max(1, Math.trunc(target.page));
  const capped = Math.min(100, Math.max(1, Math.trunc(limit)));
  return (
    `https://api.sunnah.com/v1/collections/${target.collection}` +
    `/books/${target.book}/hadiths?limit=${capped}&page=${page}`
  );
}

/** `next` is the next page inside the current book, or null when the book ends. */
export function readNextPageNumber(payload: unknown): number | null {
  if (!isRecord(payload)) return null;
  const next = payload.next;
  return typeof next === "number" && Number.isSafeInteger(next) && next >= 1 && next <= 1_000_000
    ? next
    : null;
}

export function readBookNumbers(payload: unknown): string[] {
  if (!isRecord(payload) || !Array.isArray(payload.data)) return [];
  const numbers: string[] = [];
  for (const entry of payload.data) {
    if (!isRecord(entry)) continue;
    const raw = entry.bookNumber;
    const text = typeof raw === "string" ? raw.trim() : typeof raw === "number" ? String(raw) : "";
    if (/^[0-9]{1,6}$/.test(text)) numbers.push(text);
  }
  return numbers;
}

export function readCollectionNames(payload: unknown): string[] {
  if (!isRecord(payload) || !Array.isArray(payload.data)) return [];
  const names: string[] = [];
  for (const entry of payload.data) {
    if (!isRecord(entry)) continue;
    const raw = entry.name;
    const text = typeof raw === "string" ? raw.trim() : "";
    if (new RegExp(`^${COLLECTION_SEGMENT}$`).test(text)) names.push(text);
  }
  return names;
}

/** The next book after the current one, or null when the collection is finished. */
export function nextBookNumber(bookNumbers: string[], current: string): string | null {
  if (bookNumbers.length === 0) return null;
  const index = bookNumbers.indexOf(current);
  if (index === -1) return bookNumbers[0];
  return bookNumbers[index + 1] ?? null;
}

/** The next collection after the current one, wrapping to the first. */
export function nextCollectionName(names: string[], current: string): string | null {
  if (names.length === 0) return null;
  const index = names.indexOf(current);
  if (index === -1) return names[0];
  return names[(index + 1) % names.length];
}

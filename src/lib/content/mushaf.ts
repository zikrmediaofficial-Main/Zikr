
/** One ayah inside a mushaf page, keyed short to keep the per-page payload small. */
export type MushafAyah = {
  s: number;
  a: number;
  t: string;
  /** 1 when the source basmala was split out of this first ayah. */
  b?: 1;
  sajda?: 1;
};

export type MushafPage = {
  page: number;
  juz: number | null;
  hizb: number | null;
  surahs: { id: number; name: string }[];
  ayahs: MushafAyah[];
};

export type MushafIndex = {
  pages: { p: number; juz: number | null; surahs: number[] }[];
  surahs: { id: number; name: string; slug: string; ayahs: number; place: string; page?: number }[];
};

export const MUSHAF_TOTAL_PAGES = 604;

export function isValidPage(page: number): boolean {
  return Number.isInteger(page) && page >= 1 && page <= MUSHAF_TOTAL_PAGES;
}

/**
 * The worker has no filesystem, so the pages are bundled at build time from one
 * generated file instead of being read per request.
 */
async function mushafBundle(): Promise<{ pages: Record<string, unknown>; index: unknown; reciters: unknown }> {
  // Excluded from the Worker's traced files (next.config.ts): every caller is a `force-static`
  // route with `dynamicParams = false`, so this import runs during the prerender only. If a route
  // ever reaches it at request time, say so in words instead of failing with a missing module.
  try {
    const { default: bundle } = await import("../../../content/mushaf/bundle.json");
    return bundle as { pages: Record<string, unknown>; index: unknown; reciters: unknown };
  } catch (error) {
    throw new Error(
      "mushaf data is prerender-only and is not in the Worker bundle: the route that called readMushaf* must be force-static with dynamicParams = false, or the data has to be served as a static asset",
      { cause: error },
    );
  }
}

export async function readMushafIndex(): Promise<MushafIndex> {
  return (await mushafBundle()).index as MushafIndex;
}

export async function readMushafPage(page: number): Promise<MushafPage> {
  if (!isValidPage(page)) throw new Error(`mushaf page out of range: ${page}`);
  const bundle = await mushafBundle();
  const entry = bundle.pages[String(page)] as MushafPage | undefined;
  if (!entry) throw new Error(`mushaf page missing from bundle: ${page}`);
  return entry;
}

/** One hizb of the mushaf: 60 of them, four quarters each in the source data. */
export type MushafHizb = { hizb: number; start: number; end: number };

/**
 * The page files carry the quarter (1-240), so the 60 hizb boundaries are
 * derived from the pages themselves instead of a hand-typed table that could
 * drift from the text being displayed.
 */
export async function readMushafHizbs(): Promise<MushafHizb[]> {
  const bundle = await mushafBundle();
  const pages = bundle.pages as Record<string, MushafPage>;
  const first = new Map<number, number>();
  const last = new Map<number, number>();
  for (let page = 1; page <= MUSHAF_TOTAL_PAGES; page += 1) {
    const quarter = pages[String(page)]?.hizb;
    if (!quarter) continue;
    const hizb = Math.ceil(quarter / 4);
    if (!first.has(hizb)) first.set(hizb, page);
    last.set(hizb, page);
  }
  return [...first.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([hizb, start]) => ({ hizb, start, end: last.get(hizb) ?? start }));
}

export type MushafReciter = { code: string; name: string; template: string };

export async function readMushafReciters(): Promise<MushafReciter[]> {
  return (await mushafBundle()).reciters as MushafReciter[];
}

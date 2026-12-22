import "server-only";

import { isWorkerRuntime } from "@/lib/content-read-cache-d1";

/**
 * The hadith corpus in D1, read one row at a time.
 *
 * WHY THIS EXISTS. On 22 December a real visitor got Cloudflare 1102 on /hadith/abudawud/3. The
 * chain was: the Supabase gateway answered 402 to every read -> the hadith service treated that as
 * a reason to call an external API -> and before that, or instead of it, the bundled snapshot was
 * parsed. That snapshot is nine files, 38.5 MB of characters, 36,296 rows: measured at 527 ms of
 * CPU to parse and flatten in Node, on a request path whose whole CPU budget is a fraction of that.
 * The fallback was the outage.
 *
 * So the request path reads a row, not a file. This module is that read: two indexed lookups in
 * SQLite, milliseconds, no parse of anything large. The snapshot does not disappear - it becomes
 * the INPUT to a warming job (scripts/jobs/warm-hadith-mirror.mjs) that fills these tables, which
 * is the only place a 38.5 MB parse belongs.
 *
 * WHAT IT NEVER DOES. It never throws into a page: a missing binding, a missing table, a slow query
 * or a Worker that cannot reach D1 all answer null, and the caller decides what null means. That is
 * the same rule the content-read cache follows, for the same reason - a cache that cannot answer is
 * not an error, and a page must not fail because a cache is absent.
 */

export type MirrorHadithRow = {
  book_slug: string;
  hadith_number: number;
  text_ar: string;
  text_en: string | null;
  ref: string | null;
  grade_ar: string | null;
  grade_en: string | null;
};

export type MirrorHadithBook = {
  slug: string;
  name_ar: string;
  name_en: string | null;
  hadith_count: number | null;
  coverage_note: string | null;
};

type D1Binding = {
  prepare: (sql: string) => {
    bind: (...values: unknown[]) => {
      first: <T>() => Promise<T | null>;
      all: <T>() => Promise<{ results?: T[] }>;
    };
  };
};

/** The Worker's bindings, or null anywhere else. Never starts a local workerd outside the Worker. */
async function cacheDb(): Promise<D1Binding | null> {
  if (!isWorkerRuntime()) return null;
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    const binding = (env as { CACHE_DB?: D1Binding }).CACHE_DB;
    return binding && typeof binding.prepare === "function" ? binding : null;
  } catch {
    return null;
  }
}

const ROW_COLUMNS = "book_slug, hadith_number, text_ar, text_en, ref, grade_ar, grade_en";

/** One hadith, by book slug and number, or null when the mirror cannot answer. */
export async function readMirrorHadith(slug: string, number: number): Promise<MirrorHadithRow | null> {
  const binding = await cacheDb();
  if (!binding) return null;
  try {
    const statement = binding.prepare(
      `select ${ROW_COLUMNS} from hadith_mirror_rows where book_slug = ?1 and hadith_number = ?2 limit 1`,
    );
    const row = await statement.bind(slug, number).first<MirrorHadithRow>();
    return row && typeof row.text_ar === "string" ? row : null;
  } catch {
    return null;
  }
}

/** A page of one book's rows, in the corpus's own order, with the count the mirror holds. */
export async function readMirrorHadithPage(
  slug: string,
  offset: number,
  limit: number,
): Promise<{ rows: MirrorHadithRow[]; total: number } | null> {
  const binding = await cacheDb();
  if (!binding) return null;
  try {
    const countRow = await binding
      .prepare("select count(*) as total from hadith_mirror_rows where book_slug = ?1")
      .bind(slug)
      .first<{ total?: number }>();
    const total = Number(countRow?.total ?? 0);
    if (!Number.isFinite(total) || total <= 0) return null;
    const page = await binding
      .prepare(`select ${ROW_COLUMNS} from hadith_mirror_rows where book_slug = ?1 order by hadith_number asc limit ?2 offset ?3`)
      .bind(slug, Math.max(1, Math.trunc(limit)), Math.max(0, Math.trunc(offset)))
      .all<MirrorHadithRow>();
    const rows = page.results ?? [];
    return rows.length ? { rows, total } : null;
  } catch {
    return null;
  }
}

/** The book catalogue the mirror holds, or null when it cannot answer. */
export async function readMirrorHadithBooks(): Promise<MirrorHadithBook[] | null> {
  const binding = await cacheDb();
  if (!binding) return null;
  try {
    const result = await binding
      .prepare("select slug, name_ar, name_en, hadith_count, coverage_note from hadith_mirror_books order by slug asc")
      .bind()
      .all<MirrorHadithBook>();
    const rows = result.results ?? [];
    return rows.length ? rows : null;
  } catch {
    return null;
  }
}

/**
 * The tables the warming job writes and this module reads.
 *
 * Kept here rather than in the job so the shape the request path depends on is stated once, next to
 * the queries that depend on it.
 */
export const HADITH_MIRROR_SCHEMA = [
  `create table if not exists hadith_mirror_books (
     slug text primary key,
     name_ar text not null,
     name_en text,
     hadith_count integer,
     coverage_note text,
     mirrored_at integer not null
   )`,
  // hadith_number is an integer, so a lettered number (969b) cannot be stored here at all. That is a
  // permanent limit of this table, not a gap to fill later: the service skips the mirror for a
  // lettered number and goes to the database, which holds it as text. Answering it from the nearest
  // integer would serve the wrong hadith under the right-looking number. Any re-numbering migration
  // must re-run scripts/jobs/warm-hadith-mirror.mjs in the same change, or the mirror answers with
  // the previous numbering - a plausible wrong hadith instead of an honest 503.
  `create table if not exists hadith_mirror_rows (
     book_slug text not null,
     hadith_number integer not null,
     text_ar text not null,
     text_en text,
     ref text,
     grade_ar text,
     grade_en text,
     mirrored_at integer not null,
     primary key (book_slug, hadith_number)
   )`,
  `create index if not exists hadith_mirror_rows_book on hadith_mirror_rows (book_slug, hadith_number)`,
] as const;

import 'server-only';
import type { Locale } from '@/lib/i18n';
import { getLesson } from '@/lib/content/lessons';
import { adhkarData } from '@/features/adhkar/data/adhkar-data';
import { hasReviewedVerse, verifiedVerseCard, verifiedBackbitingCard, type Intent, type Lookup } from './phase-one';

const opts = { cache: 'no-store', retries: 0, timeoutMs: 1500 } as const;

/**
 * The Supabase server client is loaded when a lookup actually needs the database, not when
 * this module is evaluated.
 *
 * It used to be a module-scope import, and that is what put the public handler 765 KB over its
 * budget: the client's module graph was evaluated for every route that touched this file,
 * including the companion page, whether or not the reader ever asked a question that needs a
 * row. A module that needs a database client inside one function should import it inside that
 * function.
 */
/**
 * A plain PostgREST read with the anon key, not the Supabase SDK.
 *
 * Importing @/lib/supabase/server here cost the public handler 765 KB of startup weight: that
 * module pulls @supabase/ssr, touches next/headers and rewrites process.env.PATH at module
 * scope, and the public Worker had never carried it because only the pruned admin tree used
 * it. The lookups in this file are two GETs against PostgREST with the anon key; they do not
 * need the SDK. Keeping the SDK out of this module's graph keeps it out of the public handler.
 */
async function contentGet(path: string): Promise<unknown> {
  const { getServerEnv } = await import('@/lib/env');
  const env = getServerEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  // The corpus is read with the service key so the anon grants can be revoked; the anon key is
  // published in a public repository and a grant to it is a grant to whoever reads the repo.
  const anonKey = env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error('Missing Supabase URL or a key for the content read');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
  try {
    const response = await fetch(`${url}${path}`, {
      cache: 'no-store',
      signal: controller.signal,
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`PostgREST ${response.status}`);
    return (await response.json()) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

async function exactRow(path: string): Promise<Record<string, unknown> | null> {
  const rows = await contentGet(path);
  if (!Array.isArray(rows) || rows.length > 1) throw new Error('Invalid exact lookup result');
  if (!rows.length) return null;
  if (!rows[0] || typeof rows[0] !== 'object') throw new Error('Invalid exact lookup row');
  return rows[0] as Record<string, unknown>;
}

export async function searchReviewedLibrary(intent: Intent, locale: Locale): Promise<Lookup> {
  const en = locale === 'en';
  switch (intent.kind) {
    case 'ayah': {
      if (!hasReviewedVerse(intent.key)) return { status: 'missing' };
      const [surah, ayah] = intent.key.split(':');
      const row = await exactRow(`/rest/v1/quran_ayahs?select=surah_id,ayah_number,text_uthmani&surah_id=eq.${surah}&ayah_number=eq.${ayah}&limit=2`);
      if (!row) return { status: 'missing' };
      const card = await verifiedVerseCard(row, intent.key, locale);
      return card ? { status: 'found', card } : { status: 'unverified' };
    }
    case 'dhikr': {
      const category = adhkarData[intent.key];
      // Bukhari 6306 is published on the site's morning/evening guide. If a
      // category has no item we have separately verified, use its section link
      // without an attributed quote, count or promised reward.
      const item = category.items.find(x => x.sourceUrl === 'https://sunnah.com/bukhari:6306');
      return { status: 'found', card: { kind: 'site', authority: 'site', label: en ? 'ZIKR remembrance' : 'أذكار ZIKR',
        url: '/adhkar', reference: en ? category.titleEn : category.title, source: item?.text ?? '', language: 'ar' } };
    }
    case 'story': {
      const slug = { 'story-of-yusuf': 'yusuf', 'story-of-musa': 'musa', 'battle-of-badr': 'badr' }[intent.key];
      const battle = slug === 'badr';
      const field = battle ? 'description_ar' : 'bio_ar';
      const row = await exactRow(`/rest/v1/${battle ? 'battles' : 'prophets'}?select=slug,name_ar,name_en,${field}&slug=eq.${slug}&published=is.true&limit=2`);
      if (!row) return { status: 'missing' };
      const passage = row[field];
      if (row.slug !== slug || typeof row.name_ar !== 'string' || typeof passage !== 'string' || !passage.trim()) return { status: 'unverified' };
      // A paragraph from the exact published page, not a model retelling.
      const paragraph = passage.trim().split(/\n\s*\n/u)[0];
      const excerpt = paragraph.length <= 440 ? paragraph : `${paragraph.slice(0, 440).replace(/\s+\S*$/u, '')}…`;
      return { status: 'found', card: { kind: 'story', authority: 'site', label: en ? 'ZIKR story' : 'قصة من ZIKR',
        url: `/${battle ? 'battles' : 'prophets'}/${slug}`, reference: en && typeof row.name_en === 'string' ? row.name_en : row.name_ar, source: excerpt, language: 'ar' } };
    }
    case 'lesson': {
      const result = await getLesson('tajweed', intent.key);
      if (!result) return { status: 'missing' };
      return { status: 'found', card: { kind: 'site', authority: 'site', label: en ? 'ZIKR lesson and exercise' : 'درس وتمرين من ZIKR',
        reference: result.lesson.title, url: `/lessons/tajweed/${intent.key}`, source: result.lesson.summary ?? '', language: 'ar' } };
    }
    case 'hadith': {
      const book = await exactRow('/rest/v1/hadith_books?select=id,slug&slug=eq.muslim&limit=2');
      if (!book) return { status: 'missing' };
      if (book.slug !== 'muslim' || typeof book.id !== 'string' || !/^[\da-f-]{36}$/i.test(book.id)) return { status: 'unverified' };
      const row = await exactRow(`/rest/v1/hadiths?select=book_id,hadith_number,grade_ar,text_ar&book_id=eq.${book.id}&hadith_number=eq.2589&published=is.true&limit=2`);
      if (!row) return { status: 'missing' };
      const card = verifiedBackbitingCard(row, book.id, locale);
      return card ? { status: 'found', card } : { status: 'unverified' };
    }
  }
}

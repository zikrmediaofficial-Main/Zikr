import { LocaleLink as Link } from "@/components/layout/locale-link";

import {
  ARABIC_REFERENCE_LINK,
  ARABIC_REFERENCE_NOTE,
  TEMPORARY_TAFSIR_LABEL,
  TEMPORARY_TAFSIR_NOTICE,
  TRANSLATION_ATTRIBUTION,
  TOTAL_JUZ,
  readEnglishAyahs,
  readSurahNamesEn,
  readTemporaryTafsir,
  type JuzContent,
} from '@/lib/content/tafsir-juz';

/**
 * English rendering of a juz page. Three layers, in this order of authority:
 * 1. the ayah in an approved English translation, with its attribution;
 * 2. a temporary machine translation of our Arabic tafsir, labelled as such;
 * 3. a visible path back to the Arabic tafsir, which stays the reference.
 *
 * Only the Arabic copy carries Arabic-Indic digits; this page is English.
 */
export async function JuzTafsirEnglish({ juz, content }: { juz: number; content: JuzContent }) {
  const [english, temporary, surahNames] = await Promise.all([
    readEnglishAyahs(),
    readTemporaryTafsir(),
    readSurahNamesEn(),
  ]);

  const surahName = (id: number) => surahNames[String(id)] ?? `Surah ${id}`;
  const names = content.surahs.map((surah) => surahName(surah.id)).join(' and ');
  const translated = content.ayahs.filter((ayah) => temporary[`${ayah.s}:${ayah.a}`]).length;
  const previous = juz > 1 ? juz - 1 : null;
  const next = juz < TOTAL_JUZ ? juz + 1 : null;
  const firstPage = content.surahs.find((surah) => surah.page)?.page ?? null;

  return (
    <div dir="ltr" className="space-y-10 text-left">
      <nav aria-label="Breadcrumb" className="text-sm text-brand-emeraldDeep/75">
        <Link href="/en/tafsir" className="hover:text-brand-gold">
          Tafsir
        </Link>
        <span className="mx-2">/</span>
        <span>Juz {String(juz)}</span>
      </nav>

      <header className="space-y-4 text-center">
        <h1 className="text-4xl font-bold text-brand-gold">Tafsir of Juz {String(juz)}</h1>
        <p className="mx-auto max-w-2xl text-lg leading-8 text-brand-emeraldDeep/75">
          {content.ayahs.length} ayahs of {names}. The translation of the meanings is licensed; the English tafsir under
          each ayah is temporary.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 text-sm">
          <Link
            href={`/tafsir/${juz}`}
            className="rounded-full border border-brand-gold/40 bg-brand-gold/10 px-4 py-2 font-bold hover:bg-brand-gold/20"
          >
            The Arabic tafsir — the reference
          </Link>
          {firstPage ? (
            <Link href={`/mushaf/${firstPage}`} className="rounded-full border border-brand-gold/30 px-4 py-2 hover:bg-brand-gold/10">
              Open in the mushaf
            </Link>
          ) : null}
          {previous ? (
            <Link href={`/en/tafsir/${previous}`} className="rounded-full border border-brand-gold/30 px-4 py-2 hover:bg-brand-gold/10">
              Juz {previous}
            </Link>
          ) : null}
          {next ? (
            <Link href={`/en/tafsir/${next}`} className="rounded-full border border-brand-gold/30 px-4 py-2 hover:bg-brand-gold/10">
              Juz {next}
            </Link>
          ) : null}
        </div>
      </header>

      <section className="space-y-3 rounded-2xl border border-brand-gold/25 bg-brand-gold/5 p-4">
        <p className="text-sm leading-7 text-brand-emeraldDeep/80">{TEMPORARY_TAFSIR_NOTICE}</p>
        <p className="text-sm leading-7 text-brand-emeraldDeep/80">
          {translated === content.ayahs.length
            ? 'Every ayah in this juz has its temporary English rendering.'
            : `${translated} of ${content.ayahs.length} ayahs in this juz have a temporary English rendering so far. The rest say so plainly and send you to the Arabic, which is the reference.`}
        </p>
      </section>

      <div className="space-y-10">
        {content.surahs.map((surah) => {
          const rows = content.ayahs.filter((ayah) => ayah.s === surah.id);
          if (rows.length === 0) return null;
          return (
            <section key={surah.id} className="space-y-4">
              <h2 className="text-2xl font-bold text-brand-gold">
                <Link href={`/en/quran/${surah.slug}`} className="hover:underline">
                  Surah {surahName(surah.id)}
                </Link>
              </h2>
              {rows.map((ayah) => {
                const key = `${ayah.s}:${ayah.a}`;
                const licensed = english[key];
                const rendered = temporary[key];
                return (
                  <article key={key} id={`ayah-${ayah.s}-${ayah.a}`} className="space-y-3 rounded-2xl border border-brand-gold/15 p-4">
                    <p className="text-lg leading-8">
                      <span className="mr-2 inline-flex min-w-8 justify-center rounded-full bg-brand-gold/15 px-2 py-0.5 text-sm font-bold text-[#8a6828]">
                        {ayah.a}
                      </span>
                      {licensed?.t ?? 'The English translation of this ayah is not available yet.'}
                    </p>
                    {licensed?.f ? (
                      <p className="whitespace-pre-line border-t border-brand-gold/10 pt-2 text-xs leading-6 text-brand-emeraldDeep/60">
                        {licensed.f}
                      </p>
                    ) : null}
                    <div className="border-t border-brand-gold/10 pt-3">
                      <p className="text-xs font-bold uppercase tracking-wide text-[#8a6828]">{TEMPORARY_TAFSIR_LABEL}</p>
                      <p className="mt-1 text-base leading-8 text-brand-emeraldDeep/80">
                        {rendered ??
                          'A temporary English rendering of this passage is not ready yet. The Arabic tafsir below is the reference.'}
                      </p>
                      <p className="mt-2 text-xs text-brand-emeraldDeep/60">
                        {ARABIC_REFERENCE_NOTE}{' '}
                        <Link href={`/tafsir/${juz}#ayah-${ayah.s}-${ayah.a}`} className="underline hover:text-brand-gold">
                          {ARABIC_REFERENCE_LINK}
                        </Link>
                      </p>
                    </div>
                  </article>
                );
              })}
            </section>
          );
        })}
      </div>

      <footer className="space-y-3 rounded-2xl border border-brand-gold/20 bg-brand-gold/5 p-4">
        <p className="text-sm leading-7 text-brand-emeraldDeep/75">{TRANSLATION_ATTRIBUTION}</p>
        <p className="text-sm leading-7 text-brand-emeraldDeep/75">
          Tafsir explains the meaning of the verses; it does not replace the Quranic text. Detailed rulings belong with
          qualified scholars and recognised sources.
        </p>
      </footer>
    </div>
  );
}

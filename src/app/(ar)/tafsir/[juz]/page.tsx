import { LocaleLink as Link } from "@/components/layout/locale-link";
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

import { Container } from '@/components/ui/container';
import { JuzTafsirEnglish } from '@/features/quran/components/juz-tafsir-english';
import { JuzTafsirToggle } from '@/features/quran/components/juz-tafsir-toggle';
import { getRequestLocale } from '@/lib/i18n/server';
import {
  TAFSIR_ATTRIBUTION,
  TOTAL_JUZ,
  isValidJuz,
  juzMetadata,
  juzOrdinal,
  juzOrdinalEn,
  readSurahNamesEn,
  readJuz,
  toArabicDigits,
} from '@/lib/content/tafsir-juz';
import { pageMetadata } from '@/lib/site';

type PageProps = { params: Promise<{ juz: string }> };

export const dynamicParams = false;
export const dynamic = 'force-static';
export const revalidate = false;

export function generateStaticParams() {
  return Array.from({ length: TOTAL_JUZ }, (_, index) => ({ juz: String(index + 1) }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { juz } = await params;
  const number = Number(juz);
  if (!isValidJuz(number)) {
    return pageMetadata({
      title: 'تفسير القرآن الكريم',
      description: 'تفسير القرآن الكريم آية بآية، جزء بجزء.',
      path: '/tafsir',
    });
  }
  const content = await readJuz(number);
  const meta = juzMetadata(number, content);
  if ((await getRequestLocale()) === 'en') {
    const surahNames = await readSurahNamesEn();
    const names = content.surahs.map((surah) => surahNames[String(surah.id)] ?? `Surah ${surah.id}`).join(' and ');
    return pageMetadata({
      title: `Tafsir of Juz ${juzOrdinalEn(number)} — ${names}`,
      description: `The tafsir of juz ${juzOrdinalEn(number)} ayah by ayah, with the English translation of the meanings; the Arabic tafsir is the reference.`,
      path: `/tafsir/${number}`,
    });
  }
  return pageMetadata({ ...meta, path: `/tafsir/${number}` });
}

export default async function JuzPage({ params }: PageProps) {
  const { juz } = await params;
  const number = Number(juz);
  if (!isValidJuz(number)) notFound();

  const content = await readJuz(number);
  if ((await getRequestLocale()) === 'en') {
    return (
      <Container className="py-12">
        <JuzTafsirEnglish juz={number} content={content} />
      </Container>
    );
  }
  const names = content.surahs.map((surah) => surah.name).join(' و');
  const previous = number > 1 ? number - 1 : null;
  const next = number < TOTAL_JUZ ? number + 1 : null;
  const firstPage = content.surahs.find((surah) => surah.page)?.page ?? null;

  return (
    <Container className="py-12 space-y-10">
      <nav aria-label="مسار التصفح" className="text-sm text-brand-emeraldDeep/75">
        <Link href="/tafsir" className="hover:text-brand-gold">
          التفسير
        </Link>
        <span className="mx-2">/</span>
        <span>الجزء {juzOrdinal(number)}</span>
      </nav>

      <header className="space-y-4 text-center">
        <h1 className="text-4xl font-bold text-brand-gold">تفسير الجزء {juzOrdinal(number)}</h1>
        <p className="mx-auto max-w-2xl text-lg leading-8 text-brand-emeraldDeep/75">
          {toArabicDigits(content.ayahs.length)} آية من {names}، والتفسير تحت كل آية من نفس الجزء.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 text-sm">
          {firstPage ? (
            <Link
              href={`/mushaf/${firstPage}`}
              className="rounded-full border border-brand-gold/30 px-4 py-2 hover:bg-brand-gold/10"
            >
              افتح الجزء في المصحف
            </Link>
          ) : null}
          {previous ? (
            <Link
              href={`/tafsir/${previous}`}
              className="rounded-full border border-brand-gold/30 px-4 py-2 hover:bg-brand-gold/10"
            >
              الجزء {juzOrdinal(previous)}
            </Link>
          ) : null}
          {next ? (
            <Link
              href={`/tafsir/${next}`}
              className="rounded-full border border-brand-gold/30 px-4 py-2 hover:bg-brand-gold/10"
            >
              الجزء {juzOrdinal(next)}
            </Link>
          ) : null}
        </div>
      </header>

      <JuzTafsirToggle juz={number} ayahs={content.ayahs} surahs={content.surahs}>
        <div className="space-y-10">
          {content.surahs.map((surah) => {
            const rows = content.ayahs.filter((ayah) => ayah.s === surah.id);
            if (rows.length === 0) return null;
            return (
              <section key={surah.id} className="space-y-4">
                <h2 className="text-2xl font-bold text-brand-gold">
                  <Link href={`/quran/${surah.slug}`} className="hover:underline">
                    سورة {surah.name}
                  </Link>
                </h2>
                {surah.basmala ? (
                  <p className="text-center font-arabic text-xl text-brand-gold">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</p>
                ) : null}
                {rows.map((ayah) => (
                  <article
                    key={`${ayah.s}:${ayah.a}`}
                    id={`ayah-${ayah.s}-${ayah.a}`}
                    className="rounded-2xl border border-brand-gold/15 p-4"
                  >
                    <p className="font-arabic text-xl leading-10">
                      <span className="ml-2 inline-flex min-w-8 justify-center rounded-full bg-brand-gold/15 px-2 py-0.5 text-sm font-bold text-[#8a6828]">
                        {toArabicDigits(ayah.a)}
                      </span>
                      {ayah.t}
                    </p>
                  </article>
                ))}
              </section>
            );
          })}
        </div>
      </JuzTafsirToggle>

      <footer className="space-y-3 rounded-2xl border border-brand-gold/20 bg-brand-gold/5 p-4">
        <p className="text-sm leading-7 text-brand-emeraldDeep/75">{TAFSIR_ATTRIBUTION}</p>
        <p className="text-sm leading-7 text-brand-emeraldDeep/75">
          التفسير شرح لمعاني الآيات، وليس بديلًا عن النص القرآني. والأحكام التفصيلية ترجع لأهل العلم والمصادر المعتمدة.
        </p>
      </footer>
    </Container>
  );
}

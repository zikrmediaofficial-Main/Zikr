import { t } from "@/lib/i18n/messages";
import { localizeNumber } from "@/lib/i18n/numerals";
import type { Metadata } from 'next';
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { notFound } from 'next/navigation';
import { BookmarkButton } from '@/features/quran/components/bookmark-button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Container } from '@/components/ui/container';
import { getAyahFromDb, getEnglishTafsirFromDb, getSurahMetaFromDb, getTafsirRecordFromDb } from '@/features/quran/services/quran-server';
import { EnglishTafsir, englishTafsirIsPublishable } from '@/features/quran/components/tafsir-english';
import { Button } from '@/components/ui/button';
import { ChevronLeft } from 'lucide-react';
import { ShareButton } from '@/components/ui/share-button';
import { pageMetadata } from '@/lib/site';
import { parsePositiveIntegerRouteSegment } from '@/lib/route-params';
import { getRequestLocale } from '@/lib/i18n/server';
import { siteConfig } from '@/lib/site';

export const revalidate = 3600;

interface AyahPageProps {
  params: Promise<{ surah: string; ayah: string }>;
}

export async function generateMetadata({ params }: AyahPageProps): Promise<Metadata> {
  const [p, locale] = await Promise.all([params, getRequestLocale()]);
  const isEnglish = locale === "en";
  const dir = isEnglish ? "ltr" : "rtl";
  const surahId = parsePositiveIntegerRouteSegment(p.surah);
  const ayahId = parsePositiveIntegerRouteSegment(p.ayah);

  const surahMeta = surahId !== null && ayahId !== null && surahId <= 114
    ? await getSurahMetaFromDb(surahId, locale)
    : null;
  
  // Every verse gets its own indexable page. It is not a thin duplicate: the page
  // carries the Uthmani text, the attributed translation, the tafsir, the neighbouring
  // verses (hadith, videos, occasion, story), all
  // server-rendered with a canonical URL and structured data.
  const [verse, tafsirRecord] = surahId !== null && ayahId !== null
    ? await Promise.all([
        getAyahFromDb(surahId, ayahId, locale).catch(() => null),
        getTafsirRecordFromDb(surahId, ayahId).catch(() => null),
      ])
    : [null, null];
  const verseText = (verse?.textAr ?? verse?.text ?? '').replace(/\s+/g, ' ').trim();
  const tafsirText = (isEnglish ? tafsirRecord?.tafsir_en : tafsirRecord?.tafsir_ar) ?? '';
  const description = (tafsirText || verseText).replace(/\s+/g, ' ').slice(0, 155)
    || (t(isEnglish ? "en" : "ar", "quran.page.read-the-verse-with-its-tafsir-and-transla"));

  return pageMetadata({
    title: surahMeta && ayahId !== null
      ? (isEnglish ? `${surahMeta.name} · Verse ${ayahId}` : `سورة ${surahMeta.name} - الآية ${ayahId}`)
      : (isEnglish ? `Verse ${p.ayah}` : `الآية ${p.ayah}`),
    description,
    path: `/quran/${p.surah}/${p.ayah}`,
    noindex: false,
  });
}

export default async function AyahPage({ params }: AyahPageProps) {
  const [p, locale] = await Promise.all([params, getRequestLocale()]);
  const isEnglish = locale === "en";
  const dir = isEnglish ? "ltr" : "rtl";
  const surahId = parsePositiveIntegerRouteSegment(p.surah);
  const ayahId = parsePositiveIntegerRouteSegment(p.ayah);

  if (surahId === null || surahId > 114 || ayahId === null) return notFound();

  const [dbSurahMeta, dbAyah, dbTafsirRecord, englishTafsir] = await Promise.all([
    getSurahMetaFromDb(surahId, locale),
    getAyahFromDb(surahId, ayahId, locale),
    getTafsirRecordFromDb(surahId, ayahId),
    isEnglish ? getEnglishTafsirFromDb(surahId, ayahId).catch(() => null) : Promise.resolve(null),
  ]);

  const surahMeta = dbSurahMeta;
  const ayah = dbAyah;
  const tafsir = isEnglish ? dbTafsirRecord?.tafsir_en ?? null : dbTafsirRecord?.tafsir_ar ?? null;
  const tafsirSource = dbTafsirRecord?.source_url ?? null;
  const tafsirAuthor = dbTafsirRecord?.author ?? (t(isEnglish ? "en" : "ar", "quran.page.tafsir-source"));
  const tafsirRetrievedAt = dbTafsirRecord?.retrieved_at ?? null;

  
  if (!surahMeta || !ayah) return notFound();

  return (
    <Container className='space-y-8 py-8 sm:py-12 max-w-4xl' dir={dir}>
      <div className="flex justify-between items-center">
        <nav className='arabic-muted text-sm'>
          <Link href='/'>{t(isEnglish ? "en" : "ar", "quran.page.home")}</Link> / <Link href='/quran'>{t(isEnglish ? "en" : "ar", "quran.page.quran")}</Link> /{' '}
          <Link href={`/quran/${surahMeta.number}`}>{isEnglish ? surahMeta.name : `سورة ${surahMeta.name}`}</Link> / {t(isEnglish ? "en" : "ar", "quran.page.verse")} {ayah.numberInSurah}
        </nav>
        <Link href={`/quran/${surahMeta.number}`}>
          <Button variant="ghost" size="sm">
            <ChevronLeft className="ml-2 h-4 w-4" />
            {t(isEnglish ? "en" : "ar", "quran.page.back-to-surah")}
          </Button>
        </Link>
      </div>

      <Card className="shadow-lg border-brand-gold/20">
        <CardHeader className="text-center bg-muted/30 border-b">
          <CardTitle className="text-2xl text-brand-gold">
            {isEnglish ? `${surahMeta.name} — Verse ${ayah.numberInSurah}` : `سورة ${surahMeta.name} — الآية ${localizeNumber(ayah.numberInSurah, locale)}`}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-10">
          <p className='text-4xl leading-loose text-right font-arabic' dir="rtl">
            {ayah.textAr ?? ayah.text}
          </p>
          {isEnglish ? (
            <div className="mt-6 rounded-xl bg-brand-emerald/10 p-4 text-left" dir="ltr">
              {ayah.translationAvailable && ayah.textEn ? (
                <>
                  <p className="text-lg leading-8 text-brand-cream/85">{ayah.textEn}</p>
                  {ayah.textEnEdition === "en.pickthall" ? <p className="mt-2 text-xs text-brand-cream/45">Marmaduke Pickthall (1930)</p> : null}
                </>
              ) : <p className="text-sm text-brand-cream/55">English translation is not available for this verse yet. The Arabic text remains visible.</p>}
            </div>
          ) : null}

          <div className='mt-8 flex items-center justify-between pt-6 border-t'>
            <div className="flex gap-4">
              <BookmarkButton keyRef={`quran:${surahId}:${ayah.numberInSurah}`} itemType="quran" isEnglish={isEnglish} />
              <ShareButton
                title={isEnglish ? `${surahMeta.name} — Verse ${ayah.numberInSurah}` : `سورة ${surahMeta.name} — الآية ${localizeNumber(ayah.numberInSurah, locale)}`}
                text={isEnglish && ayah.translationAvailable ? String(ayah.textEn) : (ayah.textAr ?? ayah.text)}
                label={t(isEnglish ? "en" : "ar", "quran.page.share")}
                sharedLabel={t(isEnglish ? "en" : "ar", "quran.page.share-options-opened")}
                copiedLabel={t(isEnglish ? "en" : "ar", "quran.page.verse-text-and-link-copied")}
                errorLabel={t(isEnglish ? "en" : "ar", "quran.page.unable-to-share-or-copy-this-verse")}
              />
            </div>
            <div className="text-sm text-muted-foreground">
              {isEnglish ? `Juz ${ayah.juz} | Page ${ayah.page}` : `الجزء ${ayah.juz} | الصفحة ${ayah.page}`}
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <h2 className="text-2xl font-bold text-brand-gold border-r-4 border-brand-gold pr-4">{t(isEnglish ? "en" : "ar", "quran.page.tafsir")}</h2>
        <Card>
          <CardContent className="p-8">
            {isEnglish ? (
              englishTafsirIsPublishable(englishTafsir) ? (
                <EnglishTafsir record={englishTafsir} />
              ) : (
                <p role="status" className="text-center text-muted-foreground italic">
                  {t("en", "quran.page.no-english-tafsir-is-recorded-for-this-ver")}
                </p>
              )
            ) : tafsir ? (
              <>
                <p className="text-xl leading-relaxed text-right arabic-muted" dir="rtl">
                  {tafsir}
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t pt-4 text-xs text-muted-foreground" dir="rtl">
                  <span>{t(isEnglish ? "en" : "ar", "quran.page.author")} {tafsirAuthor}</span>
                  {tafsirRetrievedAt ? <span>{t(isEnglish ? "en" : "ar", "quran.page.retrieved")} {new Date(tafsirRetrievedAt).toLocaleDateString(isEnglish ? 'en' : 'ar-EG')}</span> : null}
                  {tafsirSource ? (
                    <a href={tafsirSource} target="_blank" rel="noreferrer" className="text-brand-gold underline underline-offset-4">
                      {t(isEnglish ? "en" : "ar", "quran.page.source")}
                    </a>
                  ) : null}
                </div>
              </>
            ) : (
              <p role="status" className="text-center text-muted-foreground italic">{t("ar", "quran.page.no-english-tafsir-is-recorded-for-this-ver")}</p>
            )}
          </CardContent>
        </Card>
      </div>


      <script
        type='application/ld+json'
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'Quotation',
            text: ayah.textAr ?? ayah.text,
            inLanguage: 'ar',
            isPartOf: {
              '@type': 'Book',
              name: isEnglish ? surahMeta.name : `سورة ${surahMeta.name}`,
              url: `${siteConfig.url}/quran/${surahMeta.number}`,
            },
            url: `${siteConfig.url}/quran/${surahMeta.number}/${ayah.numberInSurah}`,
            publisher: { '@type': 'Organization', name: siteConfig.name },
          }),
        }}
      />
    </Container>
  );
}

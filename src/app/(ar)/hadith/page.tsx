import { t } from "@/lib/i18n/messages";
import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";

import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SectionHeader } from "@/components/ui/section-header";
import { getHadithBooks } from "@/features/hadith/services/hadith";
import { pageMetadata } from "@/lib/site";
import { getRequestLocale } from "@/lib/i18n/server";

// Fully static: prerendered at build time and served straight from the deployed
// assets. An ISR page (revalidate > 0) needs a writable cache at runtime, and on
// the free plan the KV write quota is 1,000 a day, so an ISR page silently falls
// back to rendering on the Worker for every request.
export const dynamic = "force-static";
export const revalidate = false;

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return pageMetadata({
    title: t(locale, "hadith.page.prophetic-hadith"),
    description:
      t(locale, "hadith.page.browse-hadith-collections-and-available-en"),
    path: "/hadith",
  });
}

const featuredHadiths = [
  {
    text: "إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ، وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى، فَمَنْ كَانَتْ هِجْرَتُهُ إِلَى دُنْيَا يُصِيبُهَا، أَوْ إِلَى امْرَأَةٍ يَنْكِحُهَا، فَهِجْرَتُهُ إِلَى مَا هَاجَرَ إِلَيْهِ.",
    narrator: "عمر بن الخطاب رضي الله عنه",
    source: "صحيح البخاري",
    reference: "الحديث رقم 1",
  },
  {
    text: "الْمُسْلِمُ مَنْ سَلِمَ الْمُسْلِمُونَ مِنْ لِسَانِهِ وَيَدِهِ، وَالْمُهَاجِرُ مَنْ هَجَرَ مَا نَهَى اللَّهُ عَنْهُ.",
    narrator: "عبد الله بن عمرو رضي الله عنهما",
    source: "صحيح البخاري",
    reference: "الحديث رقم 10",
  },
  {
    text: "لاَ يُؤْمِنُ أَحَدُكُمْ حَتَّى يُحِبَّ لأَخِيهِ مَا يُحِبُّ لِنَفْسِهِ.",
    narrator: "أنس بن مالك رضي الله عنه",
    source: "صحيح البخاري",
    reference: "الحديث رقم 13",
  },
  {
    text: "مَنْ كَانَ يُؤْمِنُ بِاللَّهِ وَالْيَوْمِ الآخِرِ فَلْيَقُلْ خَيْرًا أَوْ لِيَصْمُتْ، وَمَنْ كَانَ يُؤْمِنُ بِاللَّهِ وَالْيَوْمِ الآخِرِ فَلْيُكْرِمْ جَارَهُ، وَمَنْ كَانَ يُؤْمِنُ بِاللَّهِ وَالْيَوْمِ الآخِرِ فَلْيُكْرِمْ ضَيْفَهُ.",
    narrator: "أبو هريرة رضي الله عنه",
    source: "صحيح البخاري",
    reference: "الحديث رقم 6018",
  },
];

export default async function HadithPage() {
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const books = await getHadithBooks(locale);

  return (
    <Container className="space-y-12 py-12" dir={isEnglish ? "ltr" : "rtl"}>
      <section className="space-y-4 text-center">
        <h1 className="text-4xl font-bold text-brand-gold">
          {t(locale, "hadith.page.prophetic-hadith")}
        </h1>
        <p className="mx-auto max-w-2xl text-lg leading-8 arabic-muted">
          {t(locale, "hadith.page.an-index-of-hadith-collections-with-direct")}
        </p>
      </section>

      {/* The featured hadith are Arabic in both languages: the text is the material and
          nobody should be reading a machine translation of it. What follows the page is
          the frame, so the English page keeps the section and translates the labels. */}
      <section className="space-y-6" aria-labelledby="featured-hadith">
        <SectionHeader
          title={t(locale, "hadith.page.featured-selections")}
          subtitle={t(locale, "hadith.page.selected-hadith-from-the-sunnah-collection")}
        />

        <div className="grid gap-4 md:grid-cols-2">
            {featuredHadiths.map((hadith) => (
              <Card key={hadith.reference} className="space-y-4">
                <p className="font-arabic text-xl leading-loose text-brand-cream" dir="rtl">
                  &quot;{hadith.text}&quot;
                </p>
                <div className="space-y-1 border-t border-brand-gold/20 pt-3">
                  <p className="text-sm text-brand-gold">
                    {isEnglish ? "Narrated by: " : "الراوي: "}{hadith.narrator}
                  </p>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{hadith.source}</Badge>
                    <span className="text-xs arabic-muted">
                      {hadith.reference}
                    </span>
                  </div>
                </div>
              </Card>
            ))}
        </div>
      </section>

      <section className="space-y-6" aria-labelledby="hadith-books">
        <SectionHeader
title={t(locale, "hadith.page.hadith-collections")}
          subtitle={
            books.length > 0
              ? `${books.length.toLocaleString("en-US")} ${t(locale, "hadith.page.collections-listed-in-the-index")}`
              : (t(locale, "hadith.page.the-index-is-currently-unavailable"))
          }
        />

        {books.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {books.map((book) => (
              <Card
                key={book.slug ?? book.id}
                className="space-y-3 transition-colors hover:border-brand-gold/50"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-xl font-semibold text-brand-gold">
                      {book.name}
                    </h2>
                    {/* The route slug was printed here as if it were a subtitle:
                        abudawud, ahmad, ibnmajah. A slug is how we address a book, not
                        something to read. */}
                    {book.coverageNote && (
                      <p className="mt-1 text-xs leading-6 text-brand-cream/45">
                        {isEnglish
                          ? t(locale, "hadith.page.this-collection-is-only-partly-available")
                          : book.coverageNote}
                      </p>
                    )}
                  </div>
                  <Badge variant="secondary">
                    {book.available.toLocaleString(isEnglish ? "en-US" : "ar-EG")}
                  </Badge>
                </div>

                <Button
                  variant="ghost"
                  href={`/hadith/${book.slug ?? book.id}`}
                  className="w-full"
                >
                  {t(locale, "hadith.page.browse-hadith")}
                </Button>
              </Card>
            ))}
          </div>
        ) : (
          <Card className="p-8 text-center text-brand-cream/65">
            {t(locale, "hadith.page.unable-to-load-the-collection-index-please")}
          </Card>
        )}
      </section>

      <section className="space-y-4 text-center">
        {/*
          This card is the light reading surface (a Card is bg-paper-raised) and it sat inside a
          dark section, so it inherited the section's cream as its text colour: the contrast gate
          measured 1.06:1 against rgb(251,247,239) on /en/hadith on 19 December 2026, the first
          time that page had been measured - a near-white label on cream, text a reader cannot
          see. text-ink is 15.6:1 on the same surface.

          The heading was gold, which on this surface measures 2.13:1: also below the floor, and
          not caught because the gate measured the card rather than each text node inside it. The
          gold elsewhere on this page sits on the dark surface and is fine; these two do not.
        */}
        <Card className="space-y-4 bg-brand-gold/5 py-8 text-ink">
          <h2 className="text-2xl text-ink">{t(locale, "hadith.page.search-the-content")}</h2>
          <p className="mx-auto max-w-xl leading-7 arabic-muted">
            {t(locale, "hadith.page.search-hadith-and-the-rest-of-the-zikr-lib")}
          </p>
          <Button href="/search" variant="secondary">
            {t(locale, "hadith.page.go-to-search")}
          </Button>
        </Card>
      </section>

      <section className="text-center">
        <p className="text-sm leading-7 text-brand-cream/45">
          {t(locale, "hadith.page.texts-and-data-are-displayed-according-to")}
        </p>
        <Link
          href="/editorial-policy"
          className="mt-2 inline-flex text-sm text-brand-gold hover:text-brand-gold/80"
        >
          {t(locale, "hadith.page.source-and-review-standards")}
        </Link>
      </section>
    </Container>
  );
}

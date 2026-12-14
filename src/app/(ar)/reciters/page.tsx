'use client';

import { ListeningLinks } from "@/components/layout/listening-links";
import { useEffect, useState } from 'react';
import { getQuranReciters } from '@/features/quran/services/quran-client';
import type { Reciter } from '@/features/quran/types/quran';
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from '@/components/ui/container';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLanguage } from '@/components/layout/language-provider';
import { stripArabicMarks } from '@/lib/search/arabic-marks';

// The page's own copy, in both languages. Reciter names stay as they are: a name is a name.
const copy = {
  ar: {
    heading: 'القراء الكرام',
    intro:
      'استمع لأشهر القراء والمقرئين المعروفين بجودة قراءتهم للقرآن الكريم. هذه صفحة استماع تفاعلية وليست صفحة محتوى تحريري.',
    searchPlaceholder: 'ابحث عن قارئ...',
    listen: 'استمع إلى التلاوات',
    loading: 'جارٍ تحميل القراء…',
    empty: 'لا توجد نتائج مطابقة.',
  },
  en: {
    heading: 'Reciters',
    intro:
      'Listen to well-known reciters, chosen for the quality of their recitation. This is a listening page, not an editorial page of content.',
    searchPlaceholder: 'Search for a reciter...',
    listen: 'Listen to the recitations',
    loading: 'Loading reciters...',
    empty: 'No reciter matches that name.',
  },
} as const;


function normalizeArabic(value: string): string {
  return stripArabicMarks(value)
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim()
    .toLowerCase();
}

export default function RecitersPage() {
  const { isEnglish } = useLanguage();
  const text = copy[isEnglish ? 'en' : 'ar'];
  const [searchQuery, setSearchQuery] = useState('');
  const [reciters, setReciters] = useState<Reciter[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    getQuranReciters().then((rows) => {
      if (!active) return;
      setReciters(rows);
      setLoading(false);
    }).catch(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const query = normalizeArabic(searchQuery);
  const filtered = reciters.filter(
    (r) =>
      !query ||
      normalizeArabic(r.nameAr).includes(query) ||
      normalizeArabic(r.nameEn).includes(query),
  );

  return (
    <Container className="py-12 space-y-10">
      <ListeningLinks current="/reciters" />
      <section className="text-center space-y-4">
        <h1 className="text-4xl font-bold text-brand-gold">{text.heading}</h1>
        <p className="max-w-2xl mx-auto text-lg leading-8 arabic-muted">
          {text.intro}
        </p>
      </section>

      <section className="flex gap-2">
        <Input
          type="text"
          placeholder={text.searchPlaceholder}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="flex-1"
          dir="rtl"
        />
      </section>

      <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((reciter) => (
          <Card
            key={reciter.id}
            className="p-6 space-y-4 text-center hover:border-brand-gold/50 transition-all"
          >
            <div
              className="w-14 h-14 rounded-full bg-brand-gold/10 border border-brand-gold/20 mx-auto flex items-center justify-center"
              aria-hidden="true"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                className="w-7 h-7 text-brand-gold/60"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z" />
              </svg>
            </div>
            <div>
              <h2 className="text-lg font-bold text-brand-gold">{reciter.nameAr}</h2>
              <p className="text-sm text-brand-cream/60">{reciter.nameEn}</p>
            </div>
            <Link href={`/reciters/${reciter.id}`}>
              <Button variant="secondary" className="w-full">
                {text.listen}
              </Button>
            </Link>
          </Card>
        ))}
        {loading ? (
          <div className="col-span-full text-center py-8 arabic-muted">{text.loading}</div>
        ) : filtered.length === 0 ? (
          <div className="col-span-full text-center py-8 arabic-muted">
            {text.empty}
          </div>
        ) : null}
      </section>
    </Container>
  );
}

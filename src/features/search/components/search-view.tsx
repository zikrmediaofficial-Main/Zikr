'use client';

import { useEffect, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from '@/components/ui/container';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useLanguage } from '@/components/layout/language-provider';
import { isEnglishPath } from '@/lib/i18n/paths';
import type { PublicSearchResult } from '@/features/search/public-search-results';

const SUGGESTIONS = ['الفاتحة', 'الكهف', 'موسى', 'إبراهيم', 'الرحمن'];
const SUGGESTIONS_EN = ['Al-Fatihah', 'Surah Al-Kahf', 'Prophet Musa', 'Prophet Ibrahim', 'Ar-Rahman'];

const LABELS = {
  ar: {
    title: 'بحث شامل',
    intro: 'ابحث في القرآن والأحاديث والأنبياء والمقالات التعليمية',
    placeholder: 'اكتب اسم سورة، نبي، أو كلمة من مقال...',
    inputLabel: 'كلمة البحث',
    submit: 'بحث',
    suggestions: 'اقتراحات البحث',
    results: (count: number) => `${count} نتيجة`,
    sampled: (count: number) =>
      `${count} نتيجة من عيّنة المطابقات، والكلمات الشائعة جدًا قد يكون لها نتائج أخرى خارجها`,
    noResults: (query: string) => `لا توجد نتائج لـ "${query}". جرب كلمات أخرى.`,
    tooShort: 'اكتب حرفين على الأقل للبحث.',
    searching: 'جارٍ البحث…',
  },
  en: {
    title: 'Search',
    intro: 'Search the Quran, hadith, the prophets and our written articles',
    placeholder: 'A surah, a prophet, or a word from an article...',
    inputLabel: 'Search term',
    submit: 'Search',
    suggestions: 'Suggested searches',
    results: (count: number) => `${count} result${count === 1 ? '' : 's'}`,
    sampled: (count: number) =>
      `${count} result${count === 1 ? '' : 's'} from a sample of the matches. Very common words may have more matches outside it.`,
    noResults: (query: string) => `No results for "${query}". Try different words.`,
    tooShort: 'Type at least two characters to search.',
    searching: 'Searching…',
  },
} as const;

/**
 * The results arrive from the server.
 *
 * This used to be a client-only page: it read window.location.search in an effect and
 * fetched /api/search afterwards, so between the first paint and the end of the fetch the
 * page held a heading, a form and five chips and nothing else. A visitor on a slow phone
 * saw a blank search page, a crawler saw no results at all, and a measurement taken in
 * that window read as "no results and no empty state". The page now renders what the
 * query found before any JavaScript runs; this component only handles the form.
 */
export function SearchView({
  query,
  results,
  capped = false,
  snapshot = { used: false, rows: null },
}: {
  query: string;
  results: PublicSearchResult[];
  capped?: boolean;
  snapshot?: { used: boolean; rows: number | null };
}) {
  const { isEnglish } = useLanguage();
  const router = useRouter();
  const pathname = usePathname() ?? '/search';
  const [draft, setDraft] = useState(query);
  const [pending, startTransition] = useTransition();
  const copy = isEnglish ? LABELS.en : LABELS.ar;
  const suggestions = isEnglish ? SUGGESTIONS_EN : SUGGESTIONS;

  useEffect(() => {
    setDraft(query);
  }, [query]);

  // Stay in the tree the reader is in: the English mirror is /en/search.
  const searchPath = isEnglishPath(pathname) ? '/en/search' : '/search';

  const go = (nextQuery: string) => {
    const trimmed = nextQuery.trim();
    if (!trimmed) return;
    setDraft(trimmed);
    startTransition(() => {
      router.push(`${searchPath}?q=${encodeURIComponent(trimmed)}`);
    });
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    go(draft);
  };

  const trimmedQuery = query.trim();
  const searched = trimmedQuery.length >= 2;

  return (
    <Container className="py-12 space-y-10">
      <section className="text-center space-y-4">
        <h1 className="text-4xl font-bold text-brand-gold">{copy.title}</h1>
        <p className="max-w-2xl mx-auto text-lg leading-8 text-brand-cream/60">{copy.intro}</p>
      </section>

      <form onSubmit={handleSubmit} className="flex gap-2 max-w-2xl mx-auto">
        <Input
          type="text"
          placeholder={copy.placeholder}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229))
              event.preventDefault();
          }}
          className="flex-1 text-lg"
          dir={isEnglish ? 'ltr' : 'rtl'}
          aria-label={copy.inputLabel}
        />
        <Button type="submit" variant="primary" className="px-8" disabled={!draft.trim() || pending}>
          {pending ? copy.searching : copy.submit}
        </Button>
      </form>

      {!searched && (
        <section className="flex flex-wrap gap-2 justify-center" aria-label={copy.suggestions}>
          {suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => go(suggestion)}
              className="rounded-full border border-brand-gold/30 px-3 py-1 text-sm text-brand-cream/70 hover:border-brand-gold hover:text-brand-gold transition-colors"
            >
              {suggestion}
            </button>
          ))}
        </section>
      )}

      {searched && results.length === 0 && (
        <Card className="text-center p-8 space-y-2">
          <p className="text-brand-cream/60">{copy.noResults(trimmedQuery)}</p>
        </Card>
      )}

      {results.length > 0 && (
        <section className="space-y-4" aria-live="polite">
          {/* The count line doubles as the honesty line when the hadith branch answered from a
              sample. It is not a warning banner: it belongs where a "showing 1-20 of 340" belongs,
              and it appears only when the cap actually bit, because a line that shows up on every
              search stops being read. */}
          <p className="text-sm font-bold text-brand-cream/70">
            {capped ? copy.sampled(results.length) : copy.results(results.length)}
            {snapshot.used ? (
              <span className="block text-xs font-normal text-brand-cream/55">
                {isEnglish
                  ? `The index is not answering right now, so these results come from a saved copy of ${snapshot.rows ?? "a few thousand"} hadiths and may be incomplete.`
                  : `الفهرس لا يستجيب الآن، فهذه النتائج من نسخة محفوظة تضم ${snapshot.rows ?? "بضعة آلاف"} حديث وقد تكون ناقصة.`}
              </span>
            ) : null}
          </p>
          {/* grid-cols-1 compiles to repeat(1, minmax(0,1fr)). Without it the implicit auto
              track resolves to max-content and grows to the one-line width of the longest title
              in the result set, which pushed the cards past a 390px viewport and cut the hadith
              text at both edges. The truncate inside cannot help: the anchor was never given a
              bounded width. */}
          <div className="grid grid-cols-1 gap-3">
            {results.map((result) => (
              <Link key={`${result.type}-${result.id}`} href={result.href} className="min-w-0">
                <Card className="p-5 flex items-center gap-4 hover:border-brand-gold/50 cursor-pointer transition-all">
                  <Badge variant="outline" className="shrink-0 border-brand-gold/60 bg-brand-gold/15 text-xs text-brand-gold">
                    {result.labelAr}
                  </Badge>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-brand-cream truncate">{result.title}</h3>
                    <p className="text-sm text-brand-cream/50 truncate">{result.subtitle}</p>
                  </div>
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    className={`w-4 h-4 text-brand-gold/60 shrink-0 ${isEnglish ? '' : 'rotate-180'}`}
                    aria-hidden="true"
                  >
                    <path
                      fillRule="evenodd"
                      d="M7.21 14.77a.75.75 0 0 1 .02-1.06L11.168 10 7.23 6.29a.75.75 0 1 1 1.04-1.08l4.5 4.25a.75.75 0 0 1 0 1.08l-4.5 4.25a.75.75 0 0 1-1.06-.02Z"
                      clipRule="evenodd"
                    />
                  </svg>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      )}
    </Container>
  );
}

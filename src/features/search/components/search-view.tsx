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

/**
 * The badge on a result, in the reader's language.
 *
 * The rows arrive with `labelAr` because the index stores the Arabic label, and the view
 * rendered it as-is: an English reader got an Arabic badge over every result. The type is
 * the stable thing, so the badge is chosen by type and the stored label is the fallback
 * for a type we have not named yet.
 */
const TYPE_LABELS_EN: Record<string, string> = {
  surah: "Surah",
  ayah: "Verse",
  hadith: "Hadith",
  dua: "Dua",
  story: "Story",
  article: "Article",
  content: "Library",
  prophet: "Prophet",
  companion: "Companion",
  scholar: "Scholar",
};

function resultLabel(result: PublicSearchResult, english: boolean): string {
  return english ? (TYPE_LABELS_EN[result.type] ?? result.labelAr) : result.labelAr;
}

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
    unavailable: 'البحث غير متاح الآن. لم نستطع الوصول إلى الفهرس، وحاول مرة أخرى بعد قليل.',
    local: 'نتائج من النسخة المحلية: القرآن والمقالات فقط. الحديث والدعاء والأنبياء والمكتبة لا تُبحث الآن، لأن الفهرس غير متاح.',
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
    unavailable: 'Search is not available right now: we could not reach the index. Please try again in a moment.',
    local: 'Results from the local copy: the Quran and the articles only. Hadith, duas, the prophets and the library are not searched right now because the index is unavailable.',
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
  unavailable = false,
  local = false,
}: {
  query: string;
  results: PublicSearchResult[];
  capped?: boolean;
  /**
   * True when the answer came from the text that ships with the build. The corpus is narrower,
   * and the line above the results says which parts are missing rather than letting a reader
   * believe a short answer is a complete one.
   */
  local?: boolean;
  /**
   * True when the index did not answer. It is not the same as "no results": telling a reader
   * there are no matches when the search never ran is the kind of plausible-but-wrong answer
   * that makes them trust the site less than an honest failure does.
   */
  unavailable?: boolean;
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

      {searched && local && (
        <Card className="text-center p-6 space-y-2">
          <p className="text-sm text-brand-cream/60">{copy.local}</p>
        </Card>
      )}

      {searched && unavailable && (
        <Card className="text-center p-8 space-y-2">
          <p className="text-brand-cream/60">{copy.unavailable}</p>
        </Card>
      )}

      {searched && !unavailable && results.length === 0 && (
        <Card className="text-center p-8 space-y-2">
          <p className="text-brand-cream/60">{copy.noResults(trimmedQuery)}</p>
        </Card>
      )}

      {results.length > 0 && (
        <section className="space-y-4" aria-live="polite">
          {/* The count line doubles as the honesty line when the hadith branch answered from a
              sample. It appears only when the cap actually bit, because a line that shows up on
              every search stops being read. */}
          <p className="text-sm font-bold text-brand-cream/70">
            {capped ? copy.sampled(results.length) : copy.results(results.length)}
          </p>
          {isEnglish && (
            <p className="text-xs leading-6 text-brand-cream/50">
              Qur&apos;an verses appear in Arabic. Open a verse to read its translation.
            </p>
          )}
          <div className="grid gap-3">
            {results.map((result) => {
              // A result with no href has nowhere to go, and it says so by being text rather than a
              // link: no chevron, no pointer, no hover. A result that linked to the index looked
              // right and took the reader somewhere they did not ask for.
              const card = (
                <Card className={`p-5 flex items-center gap-4 transition-all ${result.href ? "hover:border-brand-gold/50 cursor-pointer" : ""}`}>
                  <Badge variant="outline" className="shrink-0 border-brand-gold/60 bg-brand-gold/15 text-xs text-brand-gold">
                    {resultLabel(result, isEnglish)}
                  </Badge>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-brand-cream truncate">{result.title}</h3>
                    <p className="text-sm text-brand-cream/50 truncate">{result.subtitle}</p>
                  </div>
                  {result.href && (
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
                  )}
                </Card>
              );
              return result.href
                ? <Link key={`${result.type}-${result.id}`} href={result.href}>{card}</Link>
                : <div key={`${result.type}-${result.id}`}>{card}</div>;
            })}
          </div>
        </section>
      )}
    </Container>
  );
}

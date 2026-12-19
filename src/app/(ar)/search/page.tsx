import { SearchView } from '@/features/search/components/search-view';
import { searchPage } from '@/features/search/services/search';
import { getRequestLocale } from '@/lib/i18n/server';
import type { PublicSearchResult } from '@/features/search/public-search-results';

type SearchPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * The query is answered on the server.
 *
 * The page used to ship a client component that read the query from the address bar and
 * fetched /api/search after hydration, so the first paint had no results and no empty
 * state: a crawler saw nothing, a slow phone showed a blank page, and a measurement taken
 * before the fetch finished reported "a page with no results and no empty state". Reading
 * q here means the answer is in the HTML, and the client form only navigates.
 */
export default async function SearchPage({ searchParams }: SearchPageProps) {
  const params = searchParams ? await searchParams : {};
  const raw = typeof params.q === 'string' ? params.q : '';
  const query = raw.trim();

  const locale = (await getRequestLocale()) === 'en' ? 'en' : 'ar';

  let results: PublicSearchResult[] = [];
  let capped = false;
  let unavailable = false;
  let local = false;
  if (query.length >= 2 && query.length <= 100) {
    try {
      ({ results, capped, unavailable = false, local = false } = await searchPage(query, locale));
    } catch {
      // A search that cannot reach the index shows the unavailable state rather than a 500: the
      // visitor still gets the form and their query back, and is told the search did not run.
      results = [];
      capped = false;
      unavailable = true;
    }
  }

  return <SearchView query={query} results={results} capped={capped} unavailable={unavailable} local={local} />;
}

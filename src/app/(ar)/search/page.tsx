import { SearchView } from '@/features/search/components/search-view';
import { searchContent } from '@/features/search/services/search';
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

  let results: PublicSearchResult[] = [];
  let degraded = false;
  if (query.length >= 2 && query.length <= 100) {
    try {
      const outcome = await searchContent(query);
      results = outcome.results;
      degraded = outcome.degraded;
    } catch {
      // A search that cannot reach the index still gets the form and the query back, and now
      // says so: an empty list on its own reads as "the library has nothing for this word".
      degraded = true;
    }
  }

  return <SearchView query={query} results={results} degraded={degraded} />;
}

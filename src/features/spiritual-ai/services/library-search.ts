/**
 * The library's own search, called instead of a pile of ilike filters.
 *
 * The database ranks every published row of every library table against the question's
 * own words and returns them best first (ts_rank over a weighted title/body tsvector).
 * Two things the app needs and the ranking does not give: which words in the question are
 * common in this library, and which are specific to it. The gate needs that second signal
 * to tell a row that is about the question from a row that merely repeats its common
 * words.
 */

import { supabaseServerContentRequest } from '@/lib/supabase/server';

export type LibraryHit = {
  kind: string;
  table: string;
  row: Record<string, unknown>;
  rank: number;
  /** The question's lexemes this row matched, as the ranking computed them. */
  matched: string[];
};

export type LexemeWeight = {
  lexeme: string;
  documents: number;
};

export async function searchLibrary(question: string, maxRows = 8): Promise<LibraryHit[]> {
  const hits = await supabaseServerContentRequest<Array<{
    kind: string;
    table_name: string;
    row_data: Record<string, unknown>;
    rank: number;
    matched?: string[] | null;
  }>>('/rest/v1/rpc/search_library', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, max_rows: maxRows }),
    cache: 'no-store',
  });

  return (hits ?? []).map(hit => ({
    kind: String(hit.kind ?? ''),
    table: String(hit.table_name ?? ''),
    row: hit.row_data ?? {},
    rank: Number(hit.rank ?? 0),
    matched: Array.isArray(hit.matched) ? hit.matched.map(String) : [],
  }));
}

export async function questionLexemeWeights(question: string): Promise<LexemeWeight[]> {
  const rows = await supabaseServerContentRequest<Array<{ lexeme: string; documents: number }>>(
    '/rest/v1/rpc/question_lexemes',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question }),
      cache: 'no-store',
    },
  );
  return (rows ?? []).map(row => ({ lexeme: String(row.lexeme ?? ''), documents: Number(row.documents ?? 0) }));
}

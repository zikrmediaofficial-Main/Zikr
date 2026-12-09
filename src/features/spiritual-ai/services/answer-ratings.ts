import 'server-only';

import { supabaseServerAnonRequest } from '@/lib/supabase/server';

/**
 * Sends one rating to the aggregate table.
 *
 * Only what the review needs: the answer type, the references it used and the
 * verdict. The question never leaves the device — it stays in the local answer
 * log — so this table can never become a record of what people are going through.
 *
 * Best-effort: a failed insert must not cost the reader their rating, which is
 * already saved locally.
 */
export type AnswerRatingInput = {
  answerType: string;
  references: string[];
  rating: 'useful' | 'not-useful';
};

const ALLOWED_TYPES = new Set(['fatwa', 'spiritual', 'dhikr', 'general', 'plan']);

export async function recordAnswerRating(input: AnswerRatingInput): Promise<boolean> {
  if (!ALLOWED_TYPES.has(input.answerType)) return false;
  if (input.rating !== 'useful' && input.rating !== 'not-useful') return false;
  const references = input.references
    .filter((reference) => typeof reference === 'string' && reference.trim().length > 0)
    .map((reference) => reference.trim().slice(0, 160))
    .slice(0, 8);
  try {
    await supabaseServerAnonRequest('/rest/v1/companion_answer_ratings', {
      method: 'POST',
      cache: 'no-store',
      timeoutMs: 8000,
      headers: {
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        answer_type: input.answerType,
        answer_references: references,
        rating: input.rating,
      }),
    });
    return true;
  } catch (error) {
    console.warn(
      '[spiritual-ai rating] insert failed',
      error instanceof Error ? error.message : 'unknown',
    );
    return false;
  }
}

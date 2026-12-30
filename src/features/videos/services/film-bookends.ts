/**
 * The two cards every film opens and closes on, as objects rather than as a line in a spec document.
 *
 * `SPEC_BOOKENDS` has declared since it was written that a film needs an opening and a closing and that
 * each lasts at least a second and a half. Nothing read it: the spec was a declaration, the renderer had no
 * field for it, and the only card any family drew was the quran end card with its licence lines. A film
 * could open on a verse and end on a cut and no check anywhere would say a word.
 *
 * So the bookends are a value here. A film resolves them before it draws anything, `checkCompositionAgainstSpec`
 * refuses a profile whose bookends are missing or too short, and the renderer draws exactly what this returns.
 * The opening card carries the channel mark and the family's own name, which is also what stops one family
 * from sharing another's opening: a story film and a dua film open on different words by construction.
 *
 * What this deliberately does not do: it does not move the quran end card, which carries licence terms and
 * is drawn by the renderer's own EndCard style. That card is the closing bookend for a quran film, and this
 * module names it as such rather than drawing a second one over it.
 */
import { END_CARD_SECONDS } from "./end-card-credit";

/** How long the opening card holds. Long enough to read four words, short enough not to delay the film. */
export const OPENING_CARD_SECONDS = 2;

/** The floor the spec sets for either card. Below this a card is a flash, not a card. */
export const BOOKEND_MIN_SECONDS = 1.5;

export type BookendKind = "opening" | "closing";

export type FilmBookend = {
  kind: BookendKind;
  /** Seconds from the film's start. */
  startSeconds: number;
  endSeconds: number;
  /** The words on the card, Arabic, one line per entry. */
  linesAr: readonly string[];
  /** Where the block is anchored, as a fraction of the frame height. */
  anchorY: number;
  /** Who draws it: the renderer's own EndCard style, or this module's card. */
  drawnBy: "end-card-style" | "bookend-card";
};

export type FilmBookends = { opening: FilmBookend; closing: FilmBookend };

const FAMILY_LABEL_AR: Record<string, string> = {
  quran: "قرآن",
  hadith: "حديث",
  dua: "دعاء",
  adhkar: "أذكار",
  story: "قصص",
  kids: "أطفال",
  editorial: "زِكر",
};

/** The family a film belongs to, from its category and audience, the same way the composition resolves it. */
export function bookendFamily(category: string, audience: unknown): string {
  if (audience === "kids") return "kids";
  const normalized = String(category ?? "").trim().toLowerCase();
  if (normalized === "quran") return "quran";
  if (normalized === "hadith") return "hadith";
  if (normalized === "dua") return "dua";
  if (normalized === "adhkar") return "adhkar";
  if (normalized === "story" || normalized === "stories") return "story";
  return "editorial";
}

/**
 * The bookends for one film.
 *
 * `closingLineAr` is the film's own source line - the same words its source card carries - so the closing
 * card credits the same thing the film credits and a family cannot close on another family's words.
 */
export function resolveFilmBookends(input: {
  category: string;
  audience?: unknown;
  durationSeconds: number;
  /** True when the renderer already draws its licence end card, which is the closing bookend. */
  hasEndCard: boolean;
  closingLineAr?: string | null;
}): FilmBookends {
  const family = bookendFamily(input.category, input.audience);
  const duration = Math.max(0, Number(input.durationSeconds) || 0);
  const label = FAMILY_LABEL_AR[family] ?? family;
  const closingStart = Math.max(0, duration - END_CARD_SECONDS);
  const closingLine = String(input.closingLineAr ?? "").trim();
  return {
    opening: {
      kind: "opening",
      startSeconds: 0,
      endSeconds: Math.min(OPENING_CARD_SECONDS, Math.max(0, duration)),
      linesAr: ["زِكر", label],
      anchorY: 0.3,
      drawnBy: "bookend-card",
    },
    closing: {
      kind: "closing",
      startSeconds: closingStart,
      endSeconds: duration,
      linesAr: input.hasEndCard ? [] : [closingLine || "زِكر"],
      anchorY: 0.84,
      drawnBy: input.hasEndCard ? "end-card-style" : "bookend-card",
    },
  };
}

/**
 * What is wrong with a film's bookends, in the spec's own terms.
 *
 * Returned rather than thrown so the caller decides what a violation costs - the renderer refuses, the
 * studio preview shows it - and so a test can assert the exact sentence.
 */
export function bookendViolations(bookends: FilmBookends, durationSeconds: number): Array<{ rule: string; detail: string }> {
  const violations: Array<{ rule: string; detail: string }> = [];
  const duration = Math.max(0, Number(durationSeconds) || 0);
  for (const bookend of [bookends.opening, bookends.closing]) {
    const seconds = bookend.endSeconds - bookend.startSeconds;
    if (bookend.drawnBy === "end-card-style") continue;
    if (!bookend.linesAr.some((line) => line.trim().length > 0)) {
      violations.push({ rule: `bookend-${bookend.kind}-missing`, detail: `the ${bookend.kind} card carries no words` });
    }
    if (seconds < BOOKEND_MIN_SECONDS) {
      violations.push({
        rule: `bookend-${bookend.kind}-short`,
        detail: `the ${bookend.kind} card lasts ${seconds.toFixed(2)}s, under the ${BOOKEND_MIN_SECONDS}s floor`,
      });
    }
  }
  if (bookends.opening.endSeconds > bookends.closing.startSeconds) {
    violations.push({
      rule: "bookend-overlap",
      detail: `the opening ends at ${bookends.opening.endSeconds.toFixed(2)}s and the closing begins at ${bookends.closing.startSeconds.toFixed(2)}s`,
    });
  }
  if (duration > 0 && bookends.closing.endSeconds > duration + 0.01) {
    violations.push({ rule: "bookend-past-end", detail: `the closing ends at ${bookends.closing.endSeconds.toFixed(2)}s, past the film's ${duration.toFixed(2)}s` });
  }
  return violations;
}

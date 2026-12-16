import { wordsToSeconds } from "./programme-beats";

/**
 * A story spans a surah, and the span is the story: يوسف 12:4-100 is ninety-seven verses, far past what
 * one slot holds. So a story is a series - episodes in order, each a contiguous run of verses, each
 * captioned with the part it covers and numbered so a viewer can follow.
 *
 * Two rules the plan below exists to keep:
 *
 * - An episode never skips a verse. A hole in the middle of a story is invisible to whoever watches it,
 *   so a gap in what the corpus returned is a refusal, not a shorter episode.
 * - The episode ends where the slot ends, not where the text looks like a good place to stop. A verse
 *   longer than the whole slot is its own episode rather than a cut.
 *
 * The cursor is state, not text: it lives with the series and advances only when an episode publishes.
 * A branch that restarts at the first verse makes the same episode forever, which is the duplicate
 * defect wearing a different hat.
 */

export type StorySpan = { surah: number; fromAyah: number; toAyah: number };

export type StoryVerse = { ayah: number; text: string };

export type EpisodeSlice = {
  surah: number;
  fromAyah: number;
  toAyah: number;
  ayahCount: number;
  /** The verses to narrate, in mushaf order. */
  text: string;
  estimatedSeconds: number;
  /** "سورة يوسف — الآيات ٤-١٢ من ١٠٠" when a surah name is supplied, the numbers alone otherwise. */
  caption: string;
  /** Where the next episode starts, or null when this one reaches the end of the span. */
  nextAyah: number | null;
};

export type EpisodePlan =
  | { ok: true; episode: EpisodeSlice }
  | { ok: false; reasonAr: string };

export function planStoryEpisode(input: {
  span: StorySpan;
  /** The verse the next episode starts at, from the series' stored cursor. */
  cursorAyah: number;
  /** What the corpus returned for the span, in any order; the plan sorts and checks it. */
  verses: readonly StoryVerse[];
  targetSeconds: number;
  surahName?: string | null;
}): EpisodePlan {
  const { span, verses, targetSeconds } = input;
  const from = Math.min(span.fromAyah, span.toAyah);
  const to = Math.max(span.fromAyah, span.toAyah);

  if (input.cursorAyah > to) {
    return { ok: false, reasonAr: `النطاق ${span.surah}:${from}-${to} انتهى، فلا حلقة تبدأ من الآية ${input.cursorAyah}.` };
  }
  const start = Math.max(from, input.cursorAyah);

  const ordered = [...verses]
    .filter((verse) => Number.isInteger(verse.ayah) && verse.text.trim().length > 0)
    .filter((verse) => verse.ayah >= start && verse.ayah <= to)
    .sort((a, b) => a.ayah - b.ayah);

  if (!ordered.length || ordered[0].ayah !== start) {
    return { ok: false, reasonAr: `لا توجد آية عند ${span.surah}:${start}، فلا تبدأ حلقة من فراغ.` };
  }

  // Contiguity first: the run must be every verse from the cursor onwards with nothing missing. A gap is
  // refused even when the verses either side of it would fit the slot, because the episode would claim a
  // range it does not carry.
  for (let index = 1; index < ordered.length; index += 1) {
    if (ordered[index].ayah !== ordered[index - 1].ayah + 1) {
      return {
        ok: false,
        reasonAr: `الآيات المرتجعة تنقطع عند ${span.surah}:${ordered[index - 1].ayah + 1}، والحلقة لا تقرأ نطاقًا فيه ثقب.`,
      };
    }
  }

  const chosen: StoryVerse[] = [];
  let words = 0;
  for (const verse of ordered) {
    const nextWords = words + verse.text.trim().split(/\s+/).length;
    const nextSeconds = wordsToSeconds(nextWords);
    // The first verse always goes in, even alone and even over budget: cutting a verse in half would make
    // the caption a claim about a range the episode does not narrate.
    if (chosen.length > 0 && nextSeconds > targetSeconds) break;
    chosen.push(verse);
    words = nextWords;
  }

  const last = chosen[chosen.length - 1];
  const captionRange =
    chosen.length === 1 ? `${last.ayah}` : `${chosen[0].ayah}-${last.ayah}`;
  const caption = input.surahName
    ? `سورة ${input.surahName} — الآيات ${captionRange} من ${to}`
    : `سورة ${span.surah} — الآيات ${captionRange} من ${to}`;

  return {
    ok: true,
    episode: {
      surah: span.surah,
      fromAyah: chosen[0].ayah,
      toAyah: last.ayah,
      ayahCount: chosen.length,
      text: chosen.map((verse) => verse.text.trim()).join(" "),
      estimatedSeconds: wordsToSeconds(words),
      caption,
      nextAyah: last.ayah >= to ? null : last.ayah + 1,
    },
  };
}

/**
 * The cursor, derived from what actually published rather than kept in a second store.
 *
 * Main asked for a cursor that advances only when an episode publishes. The published episodes are that
 * record: each one says which verses it covered, so the next episode starts after the last published one.
 * A separate counter can drift from the videos it is supposed to describe, and the way it drifts is by
 * moving without a publish - which is the duplicate defect, the same episode made forever.
 *
 * "Nothing published yet" is its own state, not an empty list. A failed read and a series that has not
 * started look the same if both arrive as [], and the code that reads a derived cursor tends to treat empty
 * as zero - which would start a series at verse 0, or restart a series that is halfway through. So the
 * caller has to say which one it means.
 */
export type PublishedEpisode = { fromAyah: number; toAyah: number; episode?: number | null };

export type PublishedState =
  | { state: "none" }
  | { state: "published"; episodes: readonly PublishedEpisode[] };

export type CursorState =
  | { state: "none" }
  | { state: "some"; nextAyah: number };

export type NextEpisodePlan =
  | { ok: true; episode: EpisodeSlice; episodeNumber: number; cursor: CursorState }
  | { ok: false; reasonAr: string };

export function planNextStoryEpisode(input: {
  span: StorySpan;
  /** What the record says published. "none" means nothing has; it is not the same as an empty list. */
  published: PublishedState;
  verses: readonly StoryVerse[];
  targetSeconds: number;
  surahName?: string | null;
}): NextEpisodePlan {
  const from = Math.min(input.span.fromAyah, input.span.toAyah);
  const to = Math.max(input.span.fromAyah, input.span.toAyah);
  const episodes = input.published.state === "published" ? input.published.episodes : [];

  // An episode that claims verses outside the span is not a cursor to build on: it means the published
  // record and the entry disagree, and guessing which is right would put a hole in the series.
  for (const episode of episodes) {
    if (episode.fromAyah < from || episode.toAyah > to || episode.toAyah < episode.fromAyah) {
      return {
        ok: false,
        reasonAr: `حلقة منشورة تغطي ${episode.fromAyah}-${episode.toAyah} وهي خارج النطاق ${from}-${to}، فلا يُبنى عليها مؤشر.`,
      };
    }
  }

  const cursor: CursorState =
    input.published.state === "none"
      ? { state: "none" }
      : { state: "some", nextAyah: Math.max(...episodes.map((episode) => episode.toAyah)) + 1 };
  const cursorAyah = cursor.state === "none" ? from : cursor.nextAyah;

  const plan = planStoryEpisode({
    span: input.span,
    cursorAyah,
    verses: input.verses,
    targetSeconds: input.targetSeconds,
    surahName: input.surahName,
  });
  if (!plan.ok) return plan;

  // The number is written on the published row and read back, not only counted: a series that renumbers
  // itself because a row was deleted or re-published is a series a viewer cannot follow, and the number on
  // the caption is the one thing they navigate by. So the next number is one past the highest number
  // already recorded, and the count only covers rows that predate the number.
  const recorded = episodes
    .map((episode) => episode.episode)
    .filter((value): value is number => Number.isInteger(value) && (value as number) > 0);
  const episodeNumber = Math.max(episodes.length, ...(recorded.length ? recorded : [0])) + 1;

  return { ok: true, episode: plan.episode, episodeNumber, cursor };
}

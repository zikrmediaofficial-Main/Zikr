/**
 * An editorial paragraph about adhkar is not a dhikr, and it must never reach a card.
 *
 * Why this exists, separately from `assertAdhkarCardText`: that guard reads the words and looks
 * for the shapes of a sentence about the video. It let through «فيديو تجميعي يشرح فكرة ورد الصباح
 * والمساء…», which is exactly such a paragraph, and on 2026-12-16T00:13:04Z W5JzlXoFCns drew
 * «…كل بطاقة في ذِكر يجب أن تذكر المصدر أو تصف نفسها صراحة…» on its card, cut mid-sentence. The
 * phrase list was the wrong instrument: the words that must never be drawn are already written
 * down, in `CURATED_ADHKAR_TOPICS`, and they are known by identity rather than by phrasing.
 *
 * So this is the data assertion. It does not read the sentence for intent; it asks whether the
 * text is one of the editorial topics, by id or by text, and refuses if it is. The render path
 * reaches the database first (`listVideoSources("adhkar")` reads the `hadiths` table) and only
 * falls back to the curated list, which is how a paragraph that the curated list deliberately
 * excludes still got drawn: it was a row, not an entry.
 *
 * Both call sites are before anything is drawn: the seed refuses the row while the slot is
 * still a choice, and the render gate refuses a request that was written straight into the
 * table. Neither rewrites or trims the text. A refused row is recoverable; a card with an
 * article on it is a video that goes out.
 */
export type EditorialAdhkarTopic = {
  /** The curated id, e.g. `curated-adhkar-dhikr-without-exaggeration`. */
  id: string;
  /** The paragraph, as written in the curated file. */
  text: string;
};

/** Arabic diacritics, tatweel and Quranic annotation marks carry no meaning for a comparison. */
const ARABIC_MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/gu;
/** Everything that is not a letter or a digit: spaces, punctuation, guillemets, brackets. */
const NON_WORD = /[^\p{L}\p{N}]+/gu;

/**
 * A comparable form of the text: letters and digits only, no marks, no case.
 *
 * The same paragraph can be stored with different diacritics or spacing by a different writer,
 * and the comparison should not care.
 */
export function normalizeAdhkarComparableText(text: string | null | undefined): string {
  return (text ?? "")
    .normalize("NFKC")
    .replace(ARABIC_MARKS, "")
    .replace(NON_WORD, "")
    .toLowerCase();
}

/**
 * Below this, containment is not evidence. A real dhikr is short; a paragraph is not, and a
 * four-word overlap between a dhikr and an article means nothing.
 */
const MIN_COMPARABLE_LENGTH = 40;

/** Words per shingle for the overlap test. */
const SHINGLE_WORDS = 4;
/**
 * Share of the candidate's four-word runs that must already be in the topic before it is read as
 * the same paragraph. Measured on the two cards that shipped and on every renderable dhikr:
 * W5JzlXoFCns 0.75, J6NJbY5Svzg 1.00, the five renderable adhkar sources 0.00.
 */
const MAX_TOPIC_OVERLAP = 0.5;
/** Below this many words, an overlap is a coincidence; use the exact and containment tests. */
const MIN_WORDS_FOR_OVERLAP = 8;

function adhkarWords(text: string | null | undefined): string[] {
  return (
    (text ?? "")
      .normalize("NFKC")
      .replace(ARABIC_MARKS, "")
      .match(/[\p{L}\p{N}]+/gu) ?? []
  ).map((word) => word.toLowerCase());
}

function shingles(words: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i + SHINGLE_WORDS <= words.length; i += 1) {
    out.add(words.slice(i, i + SHINGLE_WORDS).join(" "));
  }
  return out;
}

/** Share of the candidate's four-word runs that also appear in the reference. */
export function adhkarShingleOverlap(candidate: string | null | undefined, reference: string | null | undefined): number {
  const candidateShingles = shingles(adhkarWords(candidate));
  if (!candidateShingles.size) return 0;
  const referenceShingles = shingles(adhkarWords(reference));
  let shared = 0;
  for (const shingle of candidateShingles) if (referenceShingles.has(shingle)) shared += 1;
  return shared / candidateShingles.size;
}

/**
 * The curated topic this entry is, if it is one.
 *
 * Three tests, cheapest first: the id, then exact or contained text (a stored copy that was
 * trimmed on the way in), then word-run overlap. The overlap test is what catches the case that
 * shipped: the card on W5JzlXoFCns was not the paragraph verbatim - it opened mid-sentence and
 * had a word inserted - so equality and containment both read it as innocent, while three of its
 * four four-word runs are the topic's.
 */
export function editorialAdhkarTopicIdFor(
  entry: { id?: unknown; text?: unknown },
  topics: readonly EditorialAdhkarTopic[],
): string | null {
  const id = typeof entry.id === "string" ? entry.id.trim() : "";
  if (id) {
    const byId = topics.find((topic) => topic.id === id);
    if (byId) return byId.id;
  }
  const raw = typeof entry.text === "string" ? entry.text : "";
  const text = normalizeAdhkarComparableText(raw);
  if (text.length < MIN_COMPARABLE_LENGTH) return null;
  for (const topic of topics) {
    const topicText = normalizeAdhkarComparableText(topic.text);
    if (topicText.length < MIN_COMPARABLE_LENGTH) continue;
    if (text === topicText || text.includes(topicText) || topicText.includes(text)) return topic.id;
  }
  if (adhkarWords(raw).length < MIN_WORDS_FOR_OVERLAP) return null;
  for (const topic of topics) {
    if (adhkarShingleOverlap(raw, topic.text) >= MAX_TOPIC_OVERLAP) return topic.id;
  }
  return null;
}

/** Refuse a source that is an editorial topic rather than a dhikr. */
export function assertNotEditorialAdhkarSource(
  entry: { id?: unknown; text?: unknown },
  topics: readonly EditorialAdhkarTopic[],
  context: string,
): void {
  const topicId = editorialAdhkarTopicIdFor(entry, topics);
  if (!topicId) return;
  throw new Error(
    `${context} is an editorial adhkar topic (${topicId}), not a dhikr; ` +
      "write the dhikr from its reference and move it to the renderable adhkar list, " +
      "so a card is drawn from the dhikr and not from an article about it",
  );
}

/**
 * Drop editorial topics from a resolved pool, naming each one it refuses.
 *
 * A refusal is a log line here rather than an exception, because one bad row should cost the
 * row and not the run: the pool has other sources and the slot can still publish. The caller
 * decides what an empty pool means.
 */
export function dropEditorialAdhkarSources<T extends { id?: unknown; text?: unknown }>(
  pool: readonly T[],
  topics: readonly EditorialAdhkarTopic[],
  context: string,
): T[] {
  const kept: T[] = [];
  for (const entry of pool) {
    const topicId = editorialAdhkarTopicIdFor(entry, topics);
    if (topicId) {
      console.error(
        `${context}: refused adhkar source ${String(entry.id ?? "(no id)")} - it is the editorial topic ${topicId}, not a dhikr`,
      );
      continue;
    }
    kept.push(entry);
  }
  return kept;
}

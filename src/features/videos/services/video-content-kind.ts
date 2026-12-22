/**
 * What kind of thing a video card is, in one word, so a viewer knows before pressing play.
 *
 * The gap this closes: every card's `metadata.content_kind` says what it is, and no surface rendered
 * it. So a card titled «سورة العصر: رأس مال الوقت والعمل الصالح» looked identical to a recitation of
 * العصر, and a viewer who pressed play expecting the surah got 49 words of reflection narrated over
 * it. Every field was honest and the card still misled by omission.
 *
 * What the data actually holds, read from the table on 21 December 2026: 127 video rows, 8 of them
 * carrying `content_kind`, and exactly four values - verified_editorial, verified_story,
 * verified_adhkar, general_reminder - the eight rows written by
 * supabase/migrations/20261002090000_verified_video_content_pack.sql. The other 119 carry none.
 *
 * So this is a closed set today and it will not stay closed, and the rule below is built for that:
 * a known kind gets its own word; a kind nobody has labelled yet gets the neutral word rather than
 * nothing, because a card whose form matters and says nothing is the defect being fixed; a card with
 * no kind at all gets nothing, because a badge on every card is decoration rather than information.
 */

export type VideoContentKindLabel = {
  kind: string;
  labelAr: string;
  labelEn: string;
};

/**
 * The four kinds in the data, with the word each one earns.
 *
 * These are labels for a form, not claims about a source: «تأمل» says the film reflects on its
 * subject, «تلاوة» would say it recites - and nothing in the current data recites, so that word is
 * deliberately absent. Add it when a kind exists that means it.
 */
const LABELS: Record<string, { ar: string; en: string }> = {
  verified_editorial: { ar: "تأمل", en: "Reflection" },
  verified_story: { ar: "قصة", en: "Story" },
  verified_adhkar: { ar: "ذكر", en: "Dhikr" },
  general_reminder: { ar: "تذكير", en: "Reminder" },
};

/** The neutral word for a kind that exists but has no label yet. Honest, and not a claim. */
const FALLBACK = { ar: "فيديو", en: "Video" };

/**
 * The label for a card, or null when it should render none.
 *
 * Null for a missing kind and for a blank one: an unlabelled card is the state 119 of the 127 rows
 * are in, and putting «فيديو» on all of them would say nothing 119 times.
 */
export function readVideoContentKind(metadata: Record<string, unknown> | null | undefined): VideoContentKindLabel | null {
  const raw = metadata?.content_kind;
  if (typeof raw !== "string") return null;
  const kind = raw.trim();
  if (!kind) return null;
  const label = LABELS[kind] ?? FALLBACK;
  return { kind, labelAr: label.ar, labelEn: label.en };
}

/** Every kind this file has a word for, so a test can prove the map is not missing one. */
export function labelledContentKinds(): string[] {
  return Object.keys(LABELS);
}

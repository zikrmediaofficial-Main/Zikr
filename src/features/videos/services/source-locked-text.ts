/**
 * A source-locked film is its source, or it is not a film.
 *
 * Two holes, one shape: a field that exists and is empty was read as a field that says something.
 *
 *  - A curated adhkar entry carries its dhikr through a corpus pointer, so its stored `text` is the
 *    empty string on purpose. The pool entry is built from the RESOLVED text, and the resolver does
 *    refuse a resolution with no words in it - so the emptiness check below is the second lock on a
 *    door that is already shut, kept because the pool is what the rotation draws from and a candidate
 *    with nothing in it costs a slot before anything further down looks at it.
 *
 *    What the resolved branch did NOT do until this file is run the adhkar card-text check. The
 *    inline branch has always asserted its own text; the resolved branch pushed whatever the source
 *    returned. So a curated entry whose reference resolved to a sentence about the video - a hadith
 *    row whose text is an editorial note, a corpus item that drifted - entered the pool as a
 *    candidate and was only stopped, if at all, by the seed-time refusal after the pick.
 *
 *  - `contentText` reads the first non-empty of textAr/text/script/prompt/narration and, until
 *    19 December, the request's own description after those. A row whose `textAr` was the empty
 *    string therefore still had "content": the description, which on the adhkar branch is the
 *    template's own boilerplate. Request 2854ce9b was written that way on 17 December and published
 *    as JuOV5ssu4KA - an empty card, and the boilerplate read out as the narration.
 *
 * Removing the description fallback closed that door for the worker. It does not close it for a row
 * whose text is emptied AFTER the render: by then the render has passed, and the row goes on being a
 * completed film with no words in it. The same is true of a write that comes from outside this
 * repository, which no worker guard can see. So the assertion below reads the STORED field rather
 * than whatever the fallbacks can assemble, and it runs where the film is made.
 *
 * What this does not do: it does not check that the text is the right dhikr. `assertAdhkarCardText`
 * decides whether a string is the content or a note about the video, and the verse gate decides
 * whether a quran body matches the mushaf. This file answers one narrower question - is there a body
 * at all - because that is the question both holes above were able to answer "yes" to.
 */

/** The categories whose film is supposed to be the source itself. */
export const SOURCE_LOCKED_CATEGORIES = ["adhkar", "hadith", "quran", "dua"] as const;

/** The stored fields a body may live in, in the order `contentText` reads them. */
const BODY_FIELDS = ["textAr", "text", "script", "prompt", "narration"] as const;

export function isSourceLockedCategory(category: unknown): boolean {
  return typeof category === "string" && (SOURCE_LOCKED_CATEGORIES as readonly string[]).includes(category);
}

/**
 * A resolved curated source with no words is not a source.
 *
 * Returned as a refusal rather than thrown: the caller collects refusals and logs them by name, so a
 * broken entry costs its own slot and says which entry it was. A throw here would take the run down
 * over one bad row, which is the failure this guard is meant to prevent, not reproduce.
 */
export function refuseEmptyResolvedSource(
  text: unknown,
  entryId: string,
): { id: string; reasonAr: string } | null {
  if (typeof text === "string" && text.trim()) return null;
  return {
    id: entryId,
    reasonAr:
      `الصف «${entryId}» يُحل إلى نص فارغ: المصدر الذي يشير إليه لم يُرجع كلمات، ` +
      "فلا يصلح مرشحًا لفيلم. أصلح المرجع أو اكتب النص في الصف نفسه.",
  };
}

/**
 * Throwing form, used before a source-locked request can become a completed film.
 *
 * An empty `textAr` is refused even when another stored field would carry a body, because an empty
 * `textAr` on a source-locked row is the exact shape both published failures had, and a fallback is
 * what let the second one through. A row that never had the field at all is judged on the fields it
 * does have - that shape predates this guard and is not the one that failed.
 */
export function assertCompletableSourceText(
  category: unknown,
  content: Record<string, unknown> | null | undefined,
  context: string,
): void {
  if (!isSourceLockedCategory(category)) return;
  const body = content ?? {};
  const textAr = body.textAr;
  if (typeof textAr === "string" && !textAr.trim()) {
    throw new Error(
      `source-locked text: ${context} carries an empty textAr. A ${String(category)} request is its ` +
        "source or it is nothing; an empty body is not a body, whatever the description says. " +
        "Restore the text from the source before this request can complete.",
    );
  }
  if (textAr === undefined) {
    const anyBody = BODY_FIELDS.some(
      (key) => typeof body[key] === "string" && String(body[key]).trim().length > 0,
    );
    if (!anyBody) {
      throw new Error(
        `source-locked text: ${context} carries no body at all - none of ` +
          `${BODY_FIELDS.join(", ")} holds a word - so a ${String(category)} film made from it would ` +
          "draw nothing and narrate whatever fallback the renderer can find.",
      );
    }
  }
}

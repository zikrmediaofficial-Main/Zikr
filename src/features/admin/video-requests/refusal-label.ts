/**
 * What a queue row's status chip should say.
 *
 * A هادي week refused by the gate is stored as `cancelled`, because that is the one status nothing
 * downstream selects: the worker claims pending, retry_wait and processing, the publisher reads the
 * publish queue, and no query in the tree asks for cancelled. The status is right; the word is not.
 * «ملغى» says a person stopped the row, and for a refused week nobody did - the gate refused it on
 * its own record, with nobody watching, on a Thursday.
 *
 * The row carries that record under `content.hadyRefused`, so the chip can say what actually
 * happened without a second column and without changing what the database will and will not select.
 */
export function hadyRefusedByGate(content: unknown): boolean {
  if (!content || typeof content !== "object" || Array.isArray(content)) return false;
  return (content as Record<string, unknown>).hadyRefused === true;
}

/** The refusal label, kept beside the predicate so a caller cannot read one and forget the other. */
export const HADY_REFUSAL_LABEL = "مرفوضة من الفحص";

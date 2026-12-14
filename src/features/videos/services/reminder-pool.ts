/**
 * Which reminder text to use next, when the pool is small enough to run out.
 *
 * The daily reminder branch has six texts and the worker creates one per slot per day, so the pool
 * cycles every day and a half. Until now the picker took the text at a rotation offset and the unique
 * content hash then refused the row, which is how a slot ended up with no video at all: the guard was
 * right, and the picker had no next move.
 *
 * So the picker asks what has already been used and takes the first unused text in rotation order. It
 * returns null only when every text in the pool has been used, which is the one case where stopping is
 * the honest answer - and the caller says so instead of quietly creating nothing.
 */
export function pickUnusedReminder(
  reminders: readonly string[],
  rotationOffset: number,
  used: ReadonlySet<string>,
): { text: string; index: number } | null {
  if (!reminders.length) return null;
  const start = ((Math.trunc(rotationOffset) % reminders.length) + reminders.length) % reminders.length;
  for (let step = 0; step < reminders.length; step += 1) {
    const index = (start + step) % reminders.length;
    const text = reminders[index];
    if (!used.has(text)) return { text, index };
  }
  return null;
}

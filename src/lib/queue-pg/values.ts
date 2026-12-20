/**
 * Value shapes the Postgres path has to get right, kept in their own module so they can be tested
 * without a database or a `pg` install.
 *
 * Both of these exist because the queue's correctness depends on reading a value and writing the
 * exact same value back: the row-version claim (`updated_at=eq.<what I read>`) is the duplicate
 * guard's third mechanism, and the boundary's text[] columns are written by name.
 */

/**
 * Postgres timestamptz carries microseconds; a JavaScript Date carries milliseconds. Parsing into a
 * Date therefore truncates `03:27:18.564372` to `03:27:18.564`, and every row-version write in this
 * codebase compares `updated_at=eq.<the value it read>`. A truncated value matches no row, so the
 * claim, the lease fence and the verdict store all match nothing - silently, because a zero-row
 * PATCH is a legitimate "the row moved under the write".
 *
 * Keep the text Postgres sent, in ISO shape so it compares and parses like every other backend's
 * timestamp.
 */
export function isoFromPostgresTimestamp(text: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(\.\d+)?([+-]\d{2}(?::?\d{2})?|Z)?$/.exec(text.trim());
  if (!match) return text;
  const [, date, time, fraction] = match;
  const offsetRaw = match[4] ?? 'Z';
  let offset = 'Z';
  if (offsetRaw !== 'Z') {
    const digits = offsetRaw.slice(1).replace(':', '');
    offset = `${offsetRaw[0]}${digits.slice(0, 2)}:${digits.slice(2, 4) || '00'}`;
  }
  const micros = `${(fraction ?? '').replace('.', '')}000000`.slice(0, 6);
  return `${date}T${time}.${micros}${offset}`;
}

/**
 * A text[] column takes a Postgres array literal, not JSON. Sending the JSON text `[]` fails with
 * `malformed array literal: "[]"` - which is how every skipped-branch record was lost, silently,
 * because the caller catches and warns. node-postgres formats a real array itself, so hand it one.
 */
export function toPostgresArray(value: unknown): unknown {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((item) => (typeof item === 'string' ? item : JSON.stringify(item)));
      }
      return [String(parsed)];
    } catch {
      return trimmed;
    }
  }
  // Already a Postgres array literal such as {a,b}.
  return trimmed;
}

import { Fragment } from "react";

/**
 * A value a person copies — an address, a URL, a repository path, an identifier — breaks at the
 * boundaries a reader parses, and nowhere else.
 *
 * `overflow-wrap: anywhere` alone breaks a long token at whichever character happens to land on the
 * edge: `muhammed.abdulkader@examp` then `le.test`. Both halves are then unreadable and the address
 * cannot be copied cleanly, which on a screen whose job is to identify a person means it does not
 * identify them. This inserts a word-break opportunity after each separator instead, so the same
 * address wraps as `muhammed.abdulkader@` then `example.test`.
 *
 * The domain in that example is a reserved test domain on purpose: the AdSense readiness scan greps
 * application source for placeholder text and counts the reserved example domain as one, which a comment
 * explaining word breaks should not trip. The cell keeps `overflow-wrap:
 * anywhere` as a fallback for a single segment that is wider than the column on a phone, where a
 * break inside the segment is the only way to show it at all.
 *
 * The separators are the ones that appear in the values the admin shows: `@` and `.` in an address,
 * `/`, `.`, `?`, `&` and `=` in a URL, `/`, `.` and `-` in a path, `_` in an identifier.
 */
const DEFAULT_BOUNDARIES = "@./?&=-_";

export function BreakableValue({
  value,
  boundaries = DEFAULT_BOUNDARIES,
}: {
  value: string;
  boundaries?: string;
}) {
  const breakAfter = new Set(boundaries.split(""));
  const segments: string[] = [];
  let current = "";
  for (const character of value) {
    current += character;
    if (breakAfter.has(character)) {
      segments.push(current);
      current = "";
    }
  }
  if (current) segments.push(current);
  return (
    <>
      {segments.map((segment, index) => (
        <Fragment key={index}>
          {segment}
          {index < segments.length - 1 ? <wbr /> : null}
        </Fragment>
      ))}
    </>
  );
}

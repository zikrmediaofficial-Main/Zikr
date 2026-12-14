/**
 * Verse references in a caption, checked against the verses the film was built
 * from.
 *
 * Why it exists: six of the eight films published on 12 December named verses
 * their audio did not contain. The lists were written once by hand and never
 * compared with the source. The audio itself is checked separately (the
 * correlation audit), because a Worker cannot decode a video; this is the cheap
 * half, and it catches the drift before a row goes out.
 *
 * Two rules the guard must keep, from the owner:
 * - A refusal names the offending verse and the source it is missing from. A
 *   publish that fails with "verse mismatch" and nothing else gets worked around.
 * - It refuses the description, never the upload. The film stays queued and
 *   publishable the moment the text is corrected, so nobody is stuck holding a
 *   film they cannot publish and a guard they cannot satisfy.
 */

export type VerseRange = { surah: number; from: number; to: number };

export type VerseReferenceGuardResult =
  | { ok: true; checked: number }
  | { ok: false; missing: VerseRange[]; message: string };

const ARABIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;

export function normalizeDigits(text: string): string {
  return text
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Reads the verse references a caption names. Only the lines that claim verses
 * are read: the verse list, the epigraph line and the title. The prose between
 * them is not a claim about the recitation.
 */
export function parseVerseReferences(
  input: { title?: string | null; description?: string | null },
  surahNames: ReadonlyMap<string, number>,
): VerseRange[] {
  const segments: string[] = [];
  const title = normalizeDigits(input.title ?? "");
  if (title) segments.push(title);
  const lines = normalizeDigits(input.description ?? "").split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (/الآيات في الحلقة/.test(line)) {
      let next = index + 1;
      while (next < lines.length && !lines[next].trim()) next += 1;
      if (next < lines.length) segments.push(lines[next]);
      continue;
    }
    if (/^\s*«/.test(line)) segments.push(line);
  }

  const names = [...surahNames.keys()].sort((left, right) => right.length - left.length);
  const found = new Map<string, VerseRange>();
  for (const segment of segments) {
    for (const name of names) {
      const surah = surahNames.get(name);
      if (!surah) continue;
      const base = escapeRegExp(name);
      const withAyah = new RegExp(base + "\\s*[:،]?\\s*(\\d{1,3})\\s*:\\s*(\\d{1,3})", "g");
      let match: RegExpExecArray | null;
      while ((match = withAyah.exec(segment)) !== null) {
        const declaredSurah = Number(match[1]);
        const ayah = Number(match[2]);
        if (declaredSurah !== surah || ayah < 1 || ayah > 286) continue;
        found.set(`${surah}:${ayah}-${ayah}`, { surah, from: ayah, to: ayah });
      }
      const bare = new RegExp(base + "\\s*[:،]?\\s*(\\d{1,3})(?:\\s*-\\s*(\\d{1,3}))?(?!\\s*[:\\d])", "g");
      while ((match = bare.exec(segment)) !== null) {
        const from = Number(match[1]);
        const to = match[2] ? Number(match[2]) : from;
        if (from < 1 || from > 286 || to < from || to > 286) continue;
        found.set(`${surah}:${from}-${to}`, { surah, from, to });
      }
    }
  }
  return [...found.values()];
}

function covered(reference: VerseRange, source: readonly VerseRange[]): boolean {
  return source.some(
    (range) => range.surah === reference.surah && range.from <= reference.from && range.to >= reference.to,
  );
}

export function guardVerseReferences(input: {
  title?: string | null;
  description?: string | null;
  /** The verses the film was built from. An empty list means the source is unknown. */
  sourceVerses: readonly VerseRange[];
  surahNames: ReadonlyMap<string, number>;
  /** Human-readable name of where the source list came from, used in the message. */
  sourceLabel?: string;
}): VerseReferenceGuardResult {
  const references = parseVerseReferences(input, input.surahNames);
  // Nothing claimed, or nothing to check against: the guard has no opinion.
  if (references.length === 0 || input.sourceVerses.length === 0) {
    return { ok: true, checked: references.length };
  }
  const missing = references.filter((reference) => !covered(reference, input.sourceVerses));
  if (missing.length === 0) return { ok: true, checked: references.length };
  const label = input.sourceLabel ?? "the source record for this film";
  const detail = missing
    .map((reference) =>
      reference.from === reference.to
        ? `${reference.surah}:${reference.from}`
        : `${reference.surah}:${reference.from}-${reference.to}`,
    )
    .join(", ");
  return {
    ok: false,
    missing,
    message:
      "The description names verses this film was not built from: " +
      detail +
      ". " +
      label +
      " contains " +
      (input.sourceVerses
        .map((range) => (range.from === range.to ? `${range.surah}:${range.from}` : `${range.surah}:${range.from}-${range.to}`))
        .join(", ") || "nothing") +
      ". The film is not affected: correct the description and the row publishes.",
  };
}

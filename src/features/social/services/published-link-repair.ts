/**
 * Repairs the reader-visible links inside an already-published caption.
 *
 * Captions used to take the app link from NEXT_PUBLIC_SITE_URL, which still
 * named the retired Vercel host in CI, so published descriptions linked a host
 * that no longer serves the app. The source line could also repeat the same URL
 * that the trailing link already carried. Both repairs live here so the
 * backfill and any later pass apply exactly the same rule.
 */

export const RETIRED_PUBLIC_HOSTS = ["zikrmediaofficial.vercel.app"] as const;

/** Every origin a text links to, lowercased, in order of appearance. */
export function linkOriginsIn(text: string): string[] {
  return (text.match(/https?:\/\/[^\s/]+/gu) ?? []).map((value) => value.toLowerCase());
}

/** The origin of a bare URL line, or null when the line is not only a URL. */
function originOf(line: string): string | null {
  if (!BARE_URL_LINE.test(line)) return null;
  const match = line.match(/^https?:\/\/[^\s/]+/u);
  return match ? match[0].toLowerCase() : null;
}

const BARE_URL_LINE = /^https?:\/\/\S+$/u;
const HTTP_ORIGIN = /^https?:\/\/[^\s/]+$/u;

export type PublishedDescriptionRepair = {
  description: string;
  changed: boolean;
  /** How many retired host links were rewritten. */
  hostReplacements: number;
  /** How many duplicate bare-link lines were dropped. */
  duplicateLinksRemoved: number;
};

export function repairPublishedDescription(input: {
  description: string;
  canonicalOrigin: string;
}): PublishedDescriptionRepair {
  const canonicalOrigin = input.canonicalOrigin.trim().replace(/\/+$/u, "");
  if (!HTTP_ORIGIN.test(canonicalOrigin)) {
    throw new Error("A bare https origin is required to repair a published description.");
  }

  const original = input.description.replace(/\r\n/gu, "\n");
  let repaired = original;
  let hostReplacements = 0;
  for (const host of RETIRED_PUBLIC_HOSTS) {
    const pattern = new RegExp("https?://" + host.replace(/\./gu, "\\."), "gu");
    hostReplacements += repaired.match(pattern)?.length ?? 0;
    repaired = repaired.replace(pattern, canonicalOrigin);
  }

  // Keep exactly one link line of OUR OWN per description: drop a line that is only a URL on the
  // canonical origin when one has already appeared above it.
  //
  // It used to require the identical URL, so a caption ending in two different paths on the same
  // host kept both. Then it dropped any second bare URL line on ANY origin, which is how a prophets
  // episode citing three passages lost two of its three quran.com links: the citation block puts one
  // bare link under each «سورة … a:b» line, and they share an origin without being duplicates of
  // each other. On 2026-12-20 a rehearsal over the whole channel showed 643 of 643 candidates would
  // have lost at least one URL that way. A rule about our own caption convention has no business
  // deleting somebody else's citation.
  const canonicalHost = canonicalOrigin.toLowerCase();
  const kept: string[] = [];
  const seenOrigins = new Set<string>();
  let duplicateLinksRemoved = 0;
  for (const line of repaired.split("\n")) {
    const trimmed = line.trim();
    const lineOrigin = originOf(trimmed);
    if (BARE_URL_LINE.test(trimmed) && lineOrigin === canonicalHost && seenOrigins.has(lineOrigin)) {
      duplicateLinksRemoved += 1;
      continue;
    }
    kept.push(line);
    for (const candidate of trimmed.match(/https?:\/\/[^\s/]+/gu) ?? []) {
      seenOrigins.add(candidate.toLowerCase());
    }
  }

  const description = kept.join("\n").replace(/\n{3,}/gu, "\n\n").trim();
  return {
    description,
    changed: description !== original.trim(),
    hostReplacements,
    duplicateLinksRemoved,
  };
}
/**
 * True when a queue row's caption still says something different from the
 * description already on the video that row published.
 *
 * Why it exists: the repair job used to reconcile a row only when it also
 * changed that video, and skipped a video that was already clean before the row
 * was touched. So a video repaired by hand kept a stale row, and the next
 * publish from that row printed the old caption again (SZp0o0zSZVI, 12
 * December). The row is the caption source; it is reconciled to the video
 * whether or not the video needed a change.
 *
 * Trailing whitespace and the final newline a provider strips are not a
 * difference worth a write.
 */
export function rowNeedsReconcile(
  rowBody: string | null | undefined,
  liveDescription: string | null | undefined,
): boolean {
  return normalizeCaption(rowBody) !== normalizeCaption(liveDescription);
}

function normalizeCaption(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n+$/g, "")
    .trim();
}

/**
 * Whether a repair changed anything other than link lines.
 *
 * The backfill is allowed to rewrite a link and to drop a repeated one. Anything
 * else in the description changing is not a link repair, and the caller should
 * skip that video and list it rather than rewrite prose nobody asked it to touch.
 */
export function describeChange(input: {
  before: string;
  after: string;
  canonicalOrigin: string;
}): { linkOnly: boolean; unexplained: string[] } {
  const canonical = input.canonicalOrigin.trim().replace(/\/+$/u, "");
  const before = input.before.replace(/\r\n/gu, "\n").split("\n");
  const after = input.after.replace(/\r\n/gu, "\n").split("\n");
  const afterLines = new Set(after.map((line) => line.trim()));
  const counts = new Map<string, number>();
  for (const line of before) {
    const trimmed = line.trim();
    counts.set(trimmed, (counts.get(trimmed) ?? 0) + 1);
  }
  const unexplained = before.filter((line) => {
    const trimmed = line.trim();
    if (!trimmed || afterLines.has(trimmed)) return false;
    // explained by the host swap alone
    const swapped = trimmed.replace(/https?:\/\/zikrmediaofficial\.vercel\.app/gu, canonical);
    if (afterLines.has(swapped)) return false;
    // explained by dropping a repeated bare link line: either the identical line
    // appeared twice, or the same origin still has a link above it in the result
    if (BARE_URL_LINE.test(trimmed)) {
      if ((counts.get(trimmed) ?? 0) > 1) return false;
      // the line as it would read after the host swap: its origin is the one the
      // dedupe rule compares against what survives
      const lineOrigin = originOf(swapped);
      if (lineOrigin && after.some((candidate) => (candidate.match(/https?:\/\/[^\s/]+/gu) ?? []).some((url) => url.toLowerCase() === lineOrigin))) {
        return false;
      }
    }
    return true;
  });
  return { linkOnly: unexplained.length === 0, unexplained };
}

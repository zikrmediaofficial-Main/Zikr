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

  // Keep exactly one copy of each link: drop a line that is only a URL when the
  // same URL already appeared above it.
  const kept: string[] = [];
  let keptText = "";
  let duplicateLinksRemoved = 0;
  for (const line of repaired.split("\n")) {
    const trimmed = line.trim();
    if (BARE_URL_LINE.test(trimmed) && keptText.includes(trimmed)) {
      duplicateLinksRemoved += 1;
      continue;
    }
    kept.push(line);
    keptText += "\n" + line;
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

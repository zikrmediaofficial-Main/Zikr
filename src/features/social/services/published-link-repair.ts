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

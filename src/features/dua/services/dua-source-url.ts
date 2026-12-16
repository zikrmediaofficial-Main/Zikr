/**
 * Turning a reference into a page a reader can open.
 *
 * The dua rows carry their citation two ways: a curated slug map for the older catalogue,
 * and a `reference` in metadata for the newer series ("tirmidhi:2140", "quran:25:74", or a
 * full quran.com URL on the oldest rows). A citation a reader cannot open is a claim, not a
 * citation, so both shapes resolve to a link.
 *
 * This lives in its own module with no imports so the mapping can be tested directly
 * instead of by matching the service's source text.
 */
export function sourceUrlFromReference(reference?: string): string | undefined {
  if (!reference) return undefined;
  const value = reference.trim();
  const quran =
    value.match(/^(?:https?:\/\/)?quran\.com\/(\d+)\/(\d+)(?:-(\d+))?$/i) ??
    value.match(/^quran:(\d+):(\d+)(?:-(\d+))?$/i);
  if (quran) {
    return `https://quran.com/${quran[1]}/${quran[2]}${quran[3] ? `-${quran[3]}` : ""}`;
  }
  const hadith = value.match(/^([a-z`'-]+):(\d+)$/i);
  if (hadith) {
    return `https://sunnah.com/${hadith[1].replace(/`/g, "")}:${hadith[2]}`;
  }
  return undefined;
}

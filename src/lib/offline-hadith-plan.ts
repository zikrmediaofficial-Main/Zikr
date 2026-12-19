/**
 * How a manifest's hadith entries are hydrated: the legacy whole-corpus file, or one file per book.
 *
 * This lives in its own module with no imports so it can be tested without React, without
 * IndexedDB and without the rest of the pack client. It is the decision two defects lived in: a
 * pack judged against a fixed list of stores (a split pack reported itself broken forever), and a
 * legacy bare hadith entry taking the per-book path (the sweep deleted the eight books it had just
 * written).
 *
 * Both shapes at once is refused rather than resolved, because a pack carrying the corpus twice is
 * a 96 MiB download nobody asked for, and silently picking one would make the other a mystery to
 * whoever reads the next bug report.
 */
const HADITH_DATASET_PREFIX = "hadith_";

export type HadithDatasetDefinition = { path: string; count: number };

export function planHadithHydration(manifest: {
  datasets: Record<string, HadithDatasetDefinition | undefined>;
}): { legacy: HadithDatasetDefinition | undefined; books: Array<[string, HadithDatasetDefinition]> } {
  const books = Object.entries(manifest.datasets)
    .filter((entry): entry is [string, HadithDatasetDefinition] => {
      const [name, definition] = entry;
      return name.startsWith(HADITH_DATASET_PREFIX) && name !== "hadith_books" && Boolean(definition);
    });
  const legacy = manifest.datasets.hadith;
  if (legacy && books.length > 0) {
    throw new Error("Offline manifest carries both a bare hadith entry and per-book hadith_* entries; the corpus must ship one way or the other, not twice.");
  }
  return { legacy, books };
}
